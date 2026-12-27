import {
  APPEAL_TICKET_SUBJECT,
  RECOVERY_TICKET_SUBJECT,
  SUPPORT_UNPROVEN_VIA,
} from '@agiworkforce/cloud-contracts/support';

/**
 * What a case says, who said it and since when, as SQL. `ticket` is the name or alias of
 * `support_tickets` in the query. A case's own `message` holds its title, or the last things
 * the customer said before a person was asked for; what they wrote first is the first
 * customer row of its conversation.
 */

/** Cases whose requester has not shown that the account they name is theirs. */
export const UNPROVEN_REQUESTER_REASONS: ReadonlySet<string> = new Set(['recovery', 'appeal']);

const sqlText = (value: string) => `'${value.replaceAll("'", "''")}'`;
const quoted = (values: Iterable<string>) => [...values].map(sqlText).join(', ');

/**
 * The first line of an appeal sent signed out, which only the server writes. Anyone who knows a
 * suspended account's address can send one, and an app that shows a ticket without the mark of
 * its messages still shows this.
 */
export const SIGNED_OUT_APPEAL_NOTICE =
  "[Sent while signed out. The sender gave this account's email address and was not verified as its owner.]";

/** The same for a message through an emailed link, added where a ticket is read as plain text. */
export const EMAIL_LINK_NOTICE =
  '[Sent from an email link. The sender was not signed in to this account.]';

/**
 * How a row of `support_handoff_messages` arrived when nobody signed in to the account it names
 * wrote it, else null. `message` is its alias. Recovery requests and signed-out appeals stored
 * before their messages were marked are told by their case and by the line above.
 */
export function unprovenViaSql(message: string): string {
  return `(case
    when ${message}.author <> 'user' then null
    when ${message}.payload ->> 'via' in (${quoted(SUPPORT_UNPROVEN_VIA)})
      then ${message}.payload ->> 'via'
    when starts_with(${message}.body, ${sqlText(SIGNED_OUT_APPEAL_NOTICE)}) then 'signed_out'
    when exists (select 1 from public.support_tickets about
                  where about.handoff_session_id = ${message}.session_id
                    and (about.escalation_reason = 'recovery'
                         or about.subject = ${sqlText(RECOVERY_TICKET_SUBJECT)}))
      then 'signed_out'
  end)`;
}

/**
 * The same as staff read it: what a visitor wrote also stays signed out after they add the
 * conversation to an account. Only the desk asks this. To the account holder the words are
 * their own, and they are the customer's for the assistant, the engine and the e-mails.
 */
export function deskViaSql(message: string): string {
  return `coalesce(${unprovenViaSql(message)}, case
    when ${message}.author = 'user'
     and ${message}.seq < (select max(claim.seq) from public.support_handoff_messages claim
                            where claim.session_id = ${message}.session_id
                              and claim.event_type = 'conversation_claimed')
      then 'signed_out'
  end)`;
}

/**
 * Whether the account that holds a conversation opened its case, whatever a visitor wrote in it
 * before: the account asked for a person itself or, when the assistant or staff opened the case,
 * had written signed in by then. A conversation without a case, whose `ticket` is a row of nulls,
 * is judged by all that was written in it. A recovery request or an appeal from before the
 * history marked such senders is told by its words.
 */
export function accountOpenedSql(ticket: string, conversationId: string): string {
  const saidBefore = `select 1 from public.support_handoff_messages said
     where said.session_id = ${conversationId} and said.author = 'user'
       and not exists (select 1 from public.support_handoff_messages opened
                        where opened.session_id = said.session_id
                          and opened.event_type = 'case_opened' and opened.seq < said.seq)`;
  return `(not exists (${saidBefore} and ${unprovenViaSql('said')} = 'signed_out')
    and coalesce(
      (select case when event.actor_kind = 'customer'
                   then event.actor_user_id is not null and not event.detail ? 'via' end
         from public.support_ticket_events event
        where event.ticket_id = ${ticket}.id and event.event_type = 'case_opened'
        order by event.created_at, event.id limit 1),
      exists (${saidBefore} and ${deskViaSql('said')} is null) or not exists (${saidBefore})))`;
}

/** A case from before cases had a reason carries `form`, and only its subject says what it is. */
function requesterUnproven(ticket: string): string {
  return `(coalesce(${ticket}.escalation_reason, '') in (${quoted(UNPROVEN_REQUESTER_REASONS)})
    or ${ticket}.subject in (${quoted([RECOVERY_TICKET_SUBJECT, APPEAL_TICKET_SUBJECT])}))`;
}

/**
 * The account that wrote the case, or null when nobody signed in did. `user_id` is not that:
 * it names the account a case is about, whoever wrote it.
 */
export function caseSenderSql(ticket: string): string {
  return `(select s.owner_user_id from public.support_handoff_sessions s
            where s.id = ${ticket}.handoff_session_id and not ${requesterUnproven(ticket)})`;
}

/**
 * Whether the account that holds the case's conversation wrote in it while signed in. What a
 * visitor wrote before the account took the conversation over is not that, nor is a message
 * through an emailed link, nor a case staff opened where the customer never wrote.
 */
export function ownerWroteSignedInSql(ticket: string): string {
  return `exists (select 1 from public.support_handoff_messages said
            where said.session_id = ${ticket}.handoff_session_id
              and said.author = 'user'
              and ${deskViaSql('said')} is null)`;
}

function firstCustomerMessage(ticket: string, column = 'm.body'): string {
  return `(select ${column} from public.support_handoff_messages m
             where m.session_id = ${ticket}.handoff_session_id and m.author = 'user'
             order by m.seq limit 1)`;
}

/** What the customer wrote to open the case, as their own ticket view shows it. */
export function openingMessageSql(ticket: string): string {
  return `coalesce(${firstCustomerMessage(ticket)}, ${ticket}.message)`;
}

const REFERENCE_LABEL = 'Charge or invoice reference: ';
const RECORD_HEADING = 'Usage record attached by the server when this report was filed.';

/** A usage report: the customer's note, then what only the people who answer it need. */
export function usageReportMessage(input: {
  note: string;
  reference: string | null;
  record: readonly string[];
}): string {
  return [
    input.note,
    ...(input.reference ? [`${REFERENCE_LABEL}${input.reference}`] : []),
    [RECORD_HEADING, ...input.record].join('\n'),
  ].join('\n\n');
}

/** Cut at the first line only the server writes, so typing one can hide words and show none. */
function withoutUsageRecord(text: string): string {
  return [REFERENCE_LABEL, RECORD_HEADING].reduce(
    (rest, line) => `split_part(${rest}, E'\\n\\n${line}', 1)`,
    text,
  );
}

/** People write who they are to get into an account, and no reader of a problem needs that. */
function wordsAreForSupportOnly(ticket: string): string {
  return `(${requesterUnproven(ticket)} or ${ticket}.category = 'account_access')`;
}

export interface CaseWordsSql {
  readonly subject: string;
  readonly message: string;
}

/**
 * What a case tells the improvement engine: the customer's words, without the account's
 * figures. Of a case about getting into an account it is what staff wrote for engineering, or
 * its title when they wrote nothing.
 */
export function engineeringWordsSql(ticket: string): CaseWordsSql {
  const own = `concat_ws(E'\\n\\n', ${withoutUsageRecord(`${ticket}.message`)}, ${withoutUsageRecord(
    firstCustomerMessage(
      ticket,
      `case when position(m.body in ${ticket}.message) = 0 then m.body end`,
    ),
  )})`;
  const summary = `(select e.summary from public.support_ticket_escalations e
                     where e.ticket_id = ${ticket}.id order by e.created_at desc, e.id limit 1)`;
  const withheld = wordsAreForSupportOnly(ticket);
  return {
    subject: `case when not ${withheld} then ${ticket}.subject end`,
    message: `case when ${withheld} then coalesce(${summary}, ${ticket}.subject) else ${own} end`,
  };
}

/** `column` of the report a case was opened from (`public.feedback f`), or null. */
export function linkedReportSql(ticket: string, column: string): string {
  return `(select ${column} from public.feedback f
            where f.support_ticket_id = ${ticket}.id order by f.created_at, f.id limit 1)`;
}

/** When a report was written. It cannot be after it arrived, whatever the device clock said. */
export const REPORT_WRITTEN_AT_SQL = 'least(coalesce(f.written_at, f.created_at), f.created_at)';

/** When the case's words were written, which for one staff opened from a report is long before. */
export function caseWrittenAtSql(ticket: string): string {
  return `coalesce(${linkedReportSql(ticket, REPORT_WRITTEN_AT_SQL)}, ${ticket}.created_at)`;
}
