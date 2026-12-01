pub(crate) fn poll_matching<T, E>(
    max_attempts: u32,
    mut probe: impl FnMut() -> Result<Vec<T>, E>,
    matches: impl Fn(&T) -> bool,
    mut wait: impl FnMut(),
) -> Result<Option<T>, E> {
    for attempt in 0..max_attempts {
        if let Some(found) = probe()?.into_iter().find(|element| matches(element)) {
            return Ok(Some(found));
        }
        if attempt + 1 < max_attempts {
            wait();
        }
    }
    Ok(None)
}

/// Probe up to `max_attempts` times, waiting between attempts, until the probe
/// finds something. An error `is_transient` accepts counts as a miss and is
/// retried on the same budget; any other error is returned at once. When the
/// budget runs out on a transient error, that error is returned.
pub(crate) fn retry_transient<T, E>(
    max_attempts: u32,
    mut probe: impl FnMut() -> Result<Option<T>, E>,
    is_transient: impl Fn(&E) -> bool,
    mut wait: impl FnMut(),
) -> Result<Option<T>, E> {
    let mut last_transient = None;
    for attempt in 0..max_attempts {
        match probe() {
            Ok(Some(found)) => return Ok(Some(found)),
            Ok(None) => last_transient = None,
            Err(error) if is_transient(&error) => last_transient = Some(error),
            Err(error) => return Err(error),
        }
        if attempt + 1 < max_attempts {
            wait();
        }
    }
    match last_transient {
        Some(error) => Err(error),
        None => Ok(None),
    }
}

#[cfg(test)]
mod tests {
    use super::{poll_matching, retry_transient};

    #[derive(Debug, PartialEq)]
    enum Probe {
        Timeout,
        Denied,
    }

    fn timeout(error: &Probe) -> bool {
        *error == Probe::Timeout
    }

    #[test]
    fn a_timeout_is_retried_until_the_probe_finds_the_element() {
        let mut probes = 0;
        let mut waits = 0;
        let result = retry_transient(
            5,
            || {
                probes += 1;
                if probes <= 2 {
                    Err(Probe::Timeout)
                } else {
                    Ok(Some("edit"))
                }
            },
            timeout,
            || waits += 1,
        );

        assert_eq!(result, Ok(Some("edit")));
        assert_eq!((probes, waits), (3, 2));
    }

    #[test]
    fn a_timeout_that_never_clears_fails_after_the_budget() {
        let mut probes = 0;
        let mut waits = 0;
        let result = retry_transient::<&str, _>(
            5,
            || {
                probes += 1;
                Err(Probe::Timeout)
            },
            timeout,
            || waits += 1,
        );

        assert_eq!(result, Err(Probe::Timeout));
        assert_eq!((probes, waits), (5, 4));
    }

    #[test]
    fn any_other_error_fails_at_once() {
        let mut probes = 0;
        let mut waits = 0;
        let result = retry_transient::<&str, _>(
            5,
            || {
                probes += 1;
                if probes == 1 {
                    Err(Probe::Timeout)
                } else {
                    Err(Probe::Denied)
                }
            },
            timeout,
            || waits += 1,
        );

        assert_eq!(result, Err(Probe::Denied));
        assert_eq!((probes, waits), (2, 1));
    }

    #[test]
    fn empty_results_still_use_the_same_budget() {
        let mut probes = 0;
        let mut waits = 0;
        let result = retry_transient::<&str, Probe>(
            5,
            || {
                probes += 1;
                Ok(None)
            },
            timeout,
            || waits += 1,
        );

        assert_eq!(result, Ok(None));
        assert_eq!((probes, waits), (5, 4));
    }

    #[test]
    fn returns_ready_fixture_without_a_blind_wait() {
        let mut waits = 0;
        let result = poll_matching(
            5,
            || Ok::<_, &str>(vec![1, 7]),
            |value| *value == 7,
            || waits += 1,
        );

        assert_eq!(result, Ok(Some(7)));
        assert_eq!(waits, 0);
    }

    #[test]
    fn waits_for_matching_fixture_instead_of_accepting_unrelated_items() {
        let mut probes = 0;
        let mut waits = 0;
        let result = poll_matching(
            5,
            || {
                probes += 1;
                Ok::<_, &str>(if probes == 3 { vec![1, 7] } else { vec![1, 2] })
            },
            |value| *value == 7,
            || waits += 1,
        );

        assert_eq!(result, Ok(Some(7)));
        assert_eq!((probes, waits), (3, 2));
    }

    #[test]
    fn exhausts_the_existing_probe_budget_without_a_final_wait() {
        let mut probes = 0;
        let mut waits = 0;
        let result = poll_matching(
            5,
            || {
                probes += 1;
                Ok::<_, &str>(vec![1, 2])
            },
            |value| *value == 7,
            || waits += 1,
        );

        assert_eq!(result, Ok(None));
        assert_eq!((probes, waits), (5, 4));
    }

    #[test]
    fn propagates_probe_errors_without_retrying_them() {
        let mut probes = 0;
        let mut waits = 0;
        let result = poll_matching::<i32, _>(
            5,
            || {
                probes += 1;
                Err("native enumeration failed")
            },
            |_| true,
            || waits += 1,
        );

        assert_eq!(result, Err("native enumeration failed"));
        assert_eq!((probes, waits), (1, 0));
    }

    #[test]
    fn never_reports_an_unread_fixture_ready() {
        let result = poll_matching::<i32, &str>(
            0,
            || panic!("unexpected probe"),
            |_| true,
            || panic!("unexpected wait"),
        );

        assert_eq!(result, Ok(None));
    }
}
