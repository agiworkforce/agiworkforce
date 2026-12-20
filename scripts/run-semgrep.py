import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import resource
import signal
import subprocess
import sys
import sysconfig
import tempfile
import time


failure_stage = 'configuration'
failure_boundary = ''

# The scan of the whole tree at one worker takes 20 to 26 minutes on the hosted
# runner and has passed 30 on the largest tree, so a 30-minute deadline killed
# healthy scans. 45 minutes leaves 15 of the job's 60 for the setup before the
# scan, the report upload and the findings gate, which together take about five.
SCAN_DEADLINE_SECONDS = 2700
STREAM_LIMIT_BYTES = 64*1024*1024
# The report carries a time for every (rule, target) pair, because the coverage
# gate needs time.fixpoint_timeouts and Semgrep writes that list only with
# --time. Its size therefore grows with files times rules: 269.7 MB on
# 2026-12-20, over the 256 MiB this limit used to be. The gate and the summary
# read the report as one string, so the limit stays below the longest string
# Node can hold (scripts/run-semgrep.test.mjs pins both). A report at this
# limit parses in Node inside a 1,280 MB heap and here at 4.6 GiB resident.
REPORT_LIMIT_BYTES = 384*1024*1024
MEMORY_SAMPLE_SECONDS = 15
MEMINFO = Path('/proc/meminfo')


class ScanMemory:
    # Memory read after the scanner has ended says nothing about the scan, so the
    # polling loop samples it while the scanner runs. Only integers are kept, a
    # sample that cannot be read is skipped, and nothing here can stop the scan.
    def __init__(self):
        self.samples = 0
        self.lowest_available = None
        self.highest_swap_used = None
        self.next_sample = None

    def sample(self, now):
        if self.next_sample is not None and now < self.next_sample:
            return
        self.next_sample = now + MEMORY_SAMPLE_SECONDS
        try:
            fields = {}
            for line in MEMINFO.read_text().splitlines():
                key, _, rest = line.partition(':')
                parts = rest.split()
                if key in ('MemAvailable', 'SwapTotal', 'SwapFree') and parts and parts[0].isdigit():
                    fields[key] = int(parts[0])
            available = fields['MemAvailable']
            swap_used = max(0, fields['SwapTotal'] - fields['SwapFree'])
        except Exception:
            return
        self.samples += 1
        self.lowest_available = available if self.lowest_available is None else min(self.lowest_available, available)
        self.highest_swap_used = swap_used if self.highest_swap_used is None else max(self.highest_swap_used, swap_used)

    def write(self, path):
        try:
            record = {'samples': self.samples}
            if self.samples:
                record['lowestAvailableKib'] = self.lowest_available
                record['highestSwapUsedKib'] = self.highest_swap_used
            # The largest process this wrapper waited for, the scanner and its
            # engine included. Linux reports KiB, macOS bytes.
            peak = int(resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss)
            record['largestChildPeakKib'] = peak // 1024 if sys.platform == 'darwin' else peak
            write_json(path, record)
        except Exception:
            pass


def require(value, message):
    if not value:
        raise RuntimeError(message)


def require_boundary(value, boundary):
    # The boundary is a fixed label, with an integer where one exists. It reaches
    # the job log, so it never carries a path, a message or exception contents.
    global failure_boundary
    if not value:
        failure_boundary = boundary
        raise RuntimeError(boundary)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2, sort_keys=True) + '\n')
    path.chmod(0o600)


def canonical_rules(config, errors):
    require(not errors and config.valid, 'Rule resolution is incomplete.')
    require(type(config.missed_rule_count) is int and config.missed_rule_count >= 0, 'Unavailable-rule metadata is invalid.')
    rules = [rule.raw for rule in config.get_rules(no_rewrite_rule_ids=False)]
    require(rules and all(isinstance(rule, dict) and isinstance(rule.get('id'), str) and rule['id'] for rule in rules), 'Available rules are empty or malformed.')
    require(len({rule['id'] for rule in rules}) == len(rules), 'Available rule identities are duplicated.')
    return {'rules': rules}


def verify_roundtrip(original, loaded, errors):
    require(not errors and loaded.valid and loaded.missed_rule_count == 0, 'Local rule bundle validation is incomplete.')
    actual = {'rules': [rule.raw for rule in loaded.get_rules(no_rewrite_rule_ids=True)]}
    require(actual == original, 'Local rule bundle changed original rule bodies, order or identities.')


def git(cwd, args):
    result = subprocess.run(['git', *args], cwd=cwd, capture_output=True, check=True)
    return result.stdout


def sources(cwd, output):
    values = sorted(set(value.decode() for value in git(cwd, ['ls-files', '-co', '--exclude-standard', '-z']).split(b'\0') if value))
    rows = []
    for name in values:
        path = cwd / name
        if path.resolve() == output.resolve():
            continue
        require(path.is_file() or path.is_symlink(), 'Source input type is unsupported.')
        data = os.readlink(path).encode() if path.is_symlink() else path.read_bytes()
        rows.append({'path': name, 'sha256': digest(data), 'bytes': len(data), 'symlink': path.is_symlink()})
    return rows


def resolve_bundle(configs, expected_version, destination):
    from semgrep import __VERSION__
    from semgrep.config_resolver import Config
    from semgrep.metrics import MetricsState
    from semgrep.state import get_state
    from semgrep.env import Env

    require(__VERSION__ == expected_version, 'Installed resolver version differs from the configured engine.')
    sdk = Env()
    root = destination.parent
    require(all(path.resolve().is_relative_to(root) for path in [sdk.user_data_folder, sdk.user_log_file, sdk.user_settings_file, sdk.version_check_cache_path, Path(tempfile.gettempdir())]), 'Resolver state escaped the owned directory.')
    state = get_state()
    state.metrics.metrics_state = MetricsState.OFF
    state.app_session.trust_env = False
    require(not state.telemetry.enabled, 'Resolver telemetry must be disabled.')
    require(state.app_session.token is None and state.settings.get('api_token') is None, 'Rule resolution must use the configured anonymous coverage.')
    config, errors = Config.from_config_list(configs, project_url=None)
    require(len(config.valid) == len(configs), 'A requested rule config is missing.')
    document = canonical_rules(config, errors)
    write_json(destination, document)
    loaded, errors = Config.from_config_list([str(destination)], project_url=None)
    verify_roundtrip(document, loaded, errors)
    return {'version': __VERSION__, 'configs': configs, 'availableRules': len(document['rules']), 'reportedUnavailableProRulesSummedAcrossConfigs': config.missed_rule_count, 'uniqueUnavailableProRuleCountUnknown': True, 'localRoundtripEqual': True}


def scanner_runtime(expected_version):
    import semgrep

    require(semgrep.__VERSION__ == expected_version, 'Installed scanner version differs from the configured engine.')
    package = Path(semgrep.__file__).resolve().parent
    owners = {Path(sysconfig.get_path(name)).resolve() / 'semgrep' for name in ('purelib', 'platlib')}
    require(package in owners, 'Scanner package is not owned by the installed interpreter.')
    module = importlib.util.find_spec('semgrep.console_scripts.entrypoint')
    entrypoint = package / 'console_scripts' / 'entrypoint.py'
    require(module is not None and module.origin is not None and Path(module.origin).resolve() == entrypoint, 'Installed scanner entrypoint is missing or foreign.')
    core = package / 'bin' / ('semgrep-core.exe' if os.name == 'nt' else 'semgrep-core')
    require(core.is_file() and not core.is_symlink() and os.access(core, os.X_OK), 'Packaged native scanner is missing or invalid.')
    interpreter = Path(sys.executable)
    require(interpreter.is_file() and os.access(interpreter, os.X_OK), 'Installed interpreter is missing or invalid.')
    files = [package / '__init__.py', entrypoint, core, interpreter]
    return {'version': semgrep.__VERSION__, 'interpreter': sys.executable,
            'path': sysconfig.get_path('scripts') + os.pathsep + os.defpath,
            'files': [{'path': str(path), 'resolved': str(path.resolve()), 'sha256': digest(path.read_bytes())} for path in files]}


def stop_owned(child):
    if child is None:
        return
    def alive():
        child.poll()
        try:
            os.killpg(child.pid, 0)
            return True
        except ProcessLookupError:
            return False
        except PermissionError:
            return True
    if not alive():
        return
    for action in (signal.SIGTERM, signal.SIGKILL):
        try:
            os.killpg(child.pid, action)
        except ProcessLookupError:
            return
        deadline = time.monotonic() + 2
        while alive() and time.monotonic() < deadline:
            time.sleep(0.05)
        if not alive():
            return
    raise RuntimeError('Owned scanner descendants remain active.')


def main():
    global failure_stage, failure_boundary
    failure_stage = 'configuration'
    failure_boundary = ''
    parser = argparse.ArgumentParser()
    parser.add_argument('--expected-version', required=True)
    parser.add_argument('--config', action='append', required=True)
    parser.add_argument('--timeout', type=int, required=True)
    parser.add_argument('--jobs', type=int, required=True)
    parser.add_argument('--state-dir', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    require(args.timeout > 0 and args.jobs > 0, 'Scanner resource configuration is invalid.')
    cwd = Path.cwd().resolve()
    state = args.state_dir.resolve()
    require(not state.is_relative_to(cwd), 'Scanner state must be outside the repository source scope.')
    require(not state.exists(), 'Scanner state directory must be fresh.')
    state.mkdir(parents=True, mode=0o700)
    os.umask(0o077)
    sys.dont_write_bytecode = True
    inherited = {name: os.environ[name] for name in ('PATH', 'SSL_CERT_FILE', 'LANG') if name in os.environ}
    os.environ.clear()
    os.environ.update(inherited)
    for name, value in {'HOME': state, 'XDG_CONFIG_HOME': state, 'XDG_CACHE_HOME': state, 'XDG_DATA_HOME': state, 'TMPDIR': state, 'SEMGREP_SETTINGS_FILE': state/'settings.yml', 'SEMGREP_LOG_FILE': state/'semgrep.log', 'SEMGREP_VERSION_CACHE_PATH': state/'version-cache', 'SEMGREP_SEND_METRICS': 'off', 'SEMGREP_ENABLE_VERSION_CHECK': '0', 'SEMGREP_OTEL_METRICS': '0', 'PYTHONDONTWRITEBYTECODE': '1'}.items():
        os.environ[name] = str(value)
    tempfile.tempdir = str(state)
    output = args.output.resolve()
    require(not output.exists(), 'Scanner report must be a fresh output.')
    bundle = state/'rules.json'
    failure_stage = 'rule-resolution'
    provenance = resolve_bundle(args.config, args.expected_version, bundle)
    failure_stage = 'scanner-runtime'
    runtime = scanner_runtime(args.expected_version)
    child_environment = dict(os.environ)
    child_environment['PATH'] = runtime['path']
    failure_stage = 'source-binding'
    head = git(cwd, ['rev-parse', 'HEAD']).decode().strip()
    tree = git(cwd, ['rev-parse', 'HEAD^{tree}']).decode().strip()
    before = sources(cwd, output)
    child = None
    def interrupted(_signum, _frame):
        raise KeyboardInterrupt()
    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGINT, interrupted)
    failure_stage = 'scanner-execution'
    memory = ScanMemory()
    try:
        with (state/'scanner.stdout.private').open('wb') as stdout, (state/'scanner.stderr.private').open('wb') as stderr:
            child = subprocess.Popen(['python', '-I', '-B', '-m', 'semgrep.console_scripts.entrypoint', 'scan', '--config', str(bundle), '--no-rewrite-rule-ids', '--metrics=off', f'--timeout={args.timeout}', f'--jobs={args.jobs}', '--time', '--json', '--output', str(output), '.'], executable=sys.executable, env=child_environment, cwd=cwd, stdout=stdout, stderr=stderr, start_new_session=True)
            started = time.monotonic()
            deadline = started + SCAN_DEADLINE_SECONDS
            memory.sample(started)
            while child.poll() is None:
                memory.sample(time.monotonic())
                require_boundary(time.monotonic() < deadline, f'deadline of {SCAN_DEADLINE_SECONDS} s exceeded')
                require_boundary(stdout.tell() + stderr.tell() <= STREAM_LIMIT_BYTES, 'output stream limit exceeded')
                time.sleep(0.1)
            code = child.returncode
            elapsed = int(time.monotonic() - started)
            require_boundary(stdout.tell() + stderr.tell() <= STREAM_LIMIT_BYTES, 'output stream limit exceeded')
    finally:
        try:
            stop_owned(child)
        finally:
            memory.write(state/'scan-memory.json')
    failure_stage = 'scanner-report'
    require_boundary(code in (0, 1), f'scanner exit status {code}')
    require_boundary(output.is_file() and not output.is_symlink(), 'report file missing')
    require_boundary(output.stat().st_size <= REPORT_LIMIT_BYTES, 'report file over the size limit')
    output.chmod(0o600)
    try:
        report = json.loads(output.read_bytes())
    except ValueError:
        report = None
        require_boundary(False, 'report is not JSON')
    except RecursionError:
        report = None
        require_boundary(False, 'report nests too deeply')
    require_boundary(isinstance(report, dict), 'report is not a JSON object')
    require_boundary(report.get('version') == args.expected_version, 'report version differs from the engine')
    require_boundary(isinstance(report.get('results'), list), 'report has no results list')
    failure_stage = 'binding-verification'
    require(head == git(cwd, ['rev-parse', 'HEAD']).decode().strip() and tree == git(cwd, ['rev-parse', 'HEAD^{tree}']).decode().strip(), 'Source revision changed during the scan.')
    require(before == sources(cwd, output), 'Source bytes changed during the scan.')
    require(runtime == scanner_runtime(args.expected_version), 'Installed scanner binding changed during execution.')
    failure_stage = 'coverage-context'
    write_json(state/'source-context.json', {**provenance, 'scannerBinding': runtime, 'head': head, 'tree': tree, 'sources': before, 'rulesSha256': digest(bundle.read_bytes()), 'reportSha256': digest(output.read_bytes()), 'actualScannerExit': code, 'sourceBeforeAfterEqual': True})
    print(f'Semgrep completed in {elapsed} s of the {SCAN_DEADLINE_SECONDS} s deadline with {len(report["results"])} finding(s); the report and coverage gate determine acceptance.')


def cli():
    try:
        main()
    except BaseException:
        boundary = f' ({failure_boundary})' if failure_boundary else ''
        sys.stderr.write(f'Semgrep failed at {failure_stage}{boundary}. This is a broken scanner, not a clean scan.\n')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(cli())
