use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::Mutex;
use tokio::time::Instant;
use uuid::Uuid;

/// Default execution timeout in seconds
const DEFAULT_TIMEOUT_SECS: u64 = 30;
/// Maximum execution timeout in seconds
const MAX_TIMEOUT_SECS: u64 = 60;
/// Default memory limit in MB (for documentation - actual enforcement is OS-dependent)
const DEFAULT_MEMORY_LIMIT_MB: u64 = 512;

/// The folder, under the user's own runtime or cache folder, that holds one
/// private folder per code execution.
const CODE_EXECUTION_FOLDER: &str = "agiworkforce-code-execution";

#[cfg(not(windows))]
const SANDBOX_PATH: &str = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin";

/// Windows resolves executables and loads system DLLs through these; a child
/// spawned with an empty environment fails to start at all.
#[cfg(windows)]
const WINDOWS_REQUIRED_ENV_VARS: &[&str] = &[
    "PATH",
    "PATHEXT",
    "SYSTEMROOT",
    "SYSTEMDRIVE",
    "WINDIR",
    "COMSPEC",
    "NUMBER_OF_PROCESSORS",
    "PROCESSOR_ARCHITECTURE",
];

/// Result of code execution in a sandbox
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CodeExecutionResult {
    /// Whether the execution completed successfully
    pub success: bool,
    /// Standard output from the execution
    pub stdout: String,
    /// Standard error from the execution
    pub stderr: String,
    /// Combined output (stdout + stderr in order received)
    pub output: String,
    /// Error message if execution failed
    pub error: Option<String>,
    /// Execution time in milliseconds
    pub execution_time_ms: u64,
    /// Process exit code (if available)
    pub exit_code: Option<i32>,
    /// Whether the process was killed due to timeout
    pub timed_out: bool,
    /// Working directory used for execution
    pub working_directory: String,
    /// Language/runtime used
    pub language: String,
}

/// Configuration for code execution
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExecutionConfig {
    /// Language to execute (python, javascript, bash, etc.)
    pub language: String,
    /// Code to execute
    pub code: String,
    /// Optional stdin input
    pub stdin: Option<String>,
    /// Timeout in seconds (default: 30, max: 60)
    pub timeout_secs: Option<u64>,
    /// Environment variables to set
    pub env_vars: Option<HashMap<String, String>>,
    /// Whether to allow network access (default: false)
    pub allow_network: bool,
    /// Memory limit in MB (advisory - enforcement is OS-dependent)
    pub memory_limit_mb: Option<u64>,
    /// Additional files to create in the sandbox before execution
    pub files: Option<HashMap<String, String>>,
}

impl Default for ExecutionConfig {
    fn default() -> Self {
        Self {
            language: "python".to_string(),
            code: String::new(),
            stdin: None,
            timeout_secs: Some(DEFAULT_TIMEOUT_SECS),
            env_vars: None,
            allow_network: false,
            memory_limit_mb: Some(DEFAULT_MEMORY_LIMIT_MB),
            files: None,
        }
    }
}

/// Language runtime configuration
#[derive(Debug, Clone)]
struct LanguageRunner {
    /// Command to run (e.g., "python3", "node")
    command: String,
    /// File extension for the script
    extension: String,
    /// Additional arguments before the script
    args: Vec<String>,
}

impl LanguageRunner {
    fn for_language(language: &str) -> Option<Self> {
        match language.to_lowercase().as_str() {
            "python" | "python3" | "py" => Some(Self {
                command: if cfg!(windows) {
                    "python".to_string()
                } else {
                    "python3".to_string()
                },
                extension: "py".to_string(),
                args: vec!["-u".to_string()], // Unbuffered output
            }),
            "javascript" | "js" | "node" => Some(Self {
                command: "node".to_string(),
                extension: "js".to_string(),
                args: vec![],
            }),
            "typescript" | "ts" => Some(Self {
                command: "npx".to_string(),
                extension: "ts".to_string(),
                args: vec!["ts-node".to_string()],
            }),
            "bash" | "sh" | "shell" => Some(Self {
                command: if cfg!(windows) {
                    "bash".to_string()
                } else {
                    "/bin/bash".to_string()
                },
                extension: "sh".to_string(),
                args: vec![],
            }),
            "powershell" | "ps1" | "pwsh" => Some(Self {
                command: if cfg!(windows) {
                    "powershell".to_string()
                } else {
                    "pwsh".to_string()
                },
                extension: "ps1".to_string(),
                args: vec![
                    "-ExecutionPolicy".to_string(),
                    "Bypass".to_string(),
                    "-File".to_string(),
                ],
            }),
            "ruby" | "rb" => Some(Self {
                command: "ruby".to_string(),
                extension: "rb".to_string(),
                args: vec![],
            }),
            "perl" | "pl" => Some(Self {
                command: "perl".to_string(),
                extension: "pl".to_string(),
                args: vec![],
            }),
            "r" | "rscript" => Some(Self {
                command: "Rscript".to_string(),
                extension: "R".to_string(),
                args: vec![],
            }),
            _ => None,
        }
    }
}

/// Build the process launch for a code execution.
///
/// Network-enabled execution retains the direct runner invocation. The
/// default network-disabled path runs under the shared sandbox policy
/// (`agiworkforce_sandbox_policy::sandboxed_program`): read-only, no network,
/// and `workspace_path`, the call's own private folder, as the one place it
/// may write. Without the OS sandbox it fails closed; environment variables
/// are not treated as a security boundary.
fn build_execution_command(
    runner: &LanguageRunner,
    script_path: &Path,
    workspace_path: &Path,
    allow_network: bool,
) -> Result<Command> {
    if allow_network {
        let mut cmd = Command::new(&runner.command);
        cmd.args(&runner.args).arg(script_path);
        return Ok(cmd);
    }

    use agiworkforce_sandbox_policy::{
        sandbox_launcher, sandboxed_program, NetworkPolicy, SandboxBackend, SandboxPolicy,
        SandboxSpec,
    };

    let backend = if cfg!(target_os = "macos") {
        SandboxBackend::MacosSeatbelt
    } else if cfg!(target_os = "linux") {
        SandboxBackend::LinuxBubblewrap
    } else {
        return Err(anyhow!(
            "Network-disabled code execution is unsupported on {}; refusing to run without OS-level egress isolation",
            std::env::consts::OS
        ));
    };
    if sandbox_launcher(backend).is_none() {
        return Err(match backend {
            SandboxBackend::MacosSeatbelt => anyhow!(
                "Network-disabled code execution requires macOS Seatbelt, but /usr/bin/sandbox-exec is unavailable; refusing unsandboxed execution"
            ),
            SandboxBackend::LinuxBubblewrap => anyhow!(
                "Network-disabled code execution requires Linux Bubblewrap (`bwrap`), but it is unavailable; refusing unsandboxed execution"
            ),
        });
    }

    let script = script_path
        .to_str()
        .ok_or_else(|| anyhow!("sandbox script path is not valid UTF-8: {script_path:?}"))?;
    let mut args = runner.args.clone();
    args.push(script.to_string());
    let policy = SandboxPolicy::ReadOnly;
    let spec = SandboxSpec {
        policy: &policy,
        workspace_dir: workspace_path,
        network_policy: NetworkPolicy::Deny,
        protected_paths: &[],
    };
    let (launcher, wrapped) =
        sandboxed_program(backend, &spec, Some(workspace_path), &runner.command, &args).map_err(
            |reason| anyhow!("Network-disabled code execution cannot be sandboxed: {reason}"),
        )?;
    let mut cmd = Command::new(launcher);
    cmd.args(wrapped);
    Ok(cmd)
}

/// Build the complete environment for the sandboxed child.
///
/// The child runs LLM-authored code with no human approval gate, and its
/// stdout is folded back into the model's context. Inheriting the desktop
/// process environment would therefore expose every ambient secret (signing
/// keys, provider API keys) to that code, so the caller must `env_clear()`
/// and apply only this map.
fn sandbox_child_env(workspace_path: &Path, config: &ExecutionConfig) -> BTreeMap<String, String> {
    let mut env = BTreeMap::new();
    let workspace = workspace_path.to_string_lossy().into_owned();

    #[cfg(not(windows))]
    env.insert("PATH".to_string(), SANDBOX_PATH.to_string());

    #[cfg(windows)]
    for key in WINDOWS_REQUIRED_ENV_VARS {
        if let Some(value) = std::env::var_os(key) {
            env.insert((*key).to_string(), value.to_string_lossy().into_owned());
        }
    }

    env.insert("HOME".to_string(), workspace.clone());
    env.insert("TMPDIR".to_string(), workspace.clone());
    env.insert("TEMP".to_string(), workspace.clone());
    env.insert("TMP".to_string(), workspace);

    if let Some(env_vars) = &config.env_vars {
        for (key, value) in env_vars {
            if crate::sys::security::env_filter::is_blocked_env_var(key) {
                tracing::warn!(
                    "[Sandbox] Blocked attempt to set dangerous environment variable: {}",
                    key
                );
                continue;
            }
            env.insert(key.clone(), value.clone());
        }
    }

    if !config.allow_network {
        env.insert("OFFLINE".to_string(), "1".to_string());
        env.insert("npm_config_offline".to_string(), "true".to_string());
        env.insert("PIP_NO_INDEX".to_string(), "1".to_string());
    }

    env
}

/// A sandbox for isolated code execution
#[derive(Debug, Clone)]
pub struct Sandbox {
    pub id: String,
    pub workspace_path: PathBuf,
    pub git_worktree: bool,
    pub isolated: bool,
    /// Active child processes in this sandbox
    active_processes: Arc<Mutex<Vec<u32>>>,
}

impl Sandbox {
    /// Create a new sandbox with the given workspace path
    pub fn new(workspace_path: PathBuf) -> Self {
        Self {
            id: Uuid::new_v4().to_string(),
            workspace_path,
            git_worktree: false,
            isolated: true,
            active_processes: Arc::new(Mutex::new(Vec::new())),
        }
    }

    /// Execute code in this sandbox using tokio::process::Command
    /// Note: This uses argument-based process spawning (not shell execution)
    /// which is safe from shell injection attacks
    pub async fn execute_code(&self, config: ExecutionConfig) -> Result<CodeExecutionResult> {
        let start_time = Instant::now();
        let mut result = CodeExecutionResult {
            language: config.language.clone(),
            working_directory: self.workspace_path.to_string_lossy().to_string(),
            ..Default::default()
        };

        // Get language runner
        let runner = LanguageRunner::for_language(&config.language).ok_or_else(|| {
            anyhow!(
                "Unsupported language: {}. Supported: python, javascript, typescript, bash, powershell, ruby, perl, r",
                config.language
            )
        })?;

        // Create additional files if provided
        if let Some(files) = &config.files {
            for (filename, content) in files {
                // SECURITY: Validate filename to prevent path traversal attacks
                // Reject any filename containing ".." or starting with absolute path
                if filename.contains("..") {
                    return Err(anyhow!(
                        "Invalid filename '{}': path traversal sequences (..) not allowed",
                        filename
                    ));
                }
                if filename.starts_with('/') || filename.starts_with('\\') {
                    return Err(anyhow!(
                        "Invalid filename '{}': absolute paths not allowed",
                        filename
                    ));
                }
                // Also check for Windows-style absolute paths (e.g., "C:\")
                if filename.len() >= 2 && filename.chars().nth(1) == Some(':') {
                    return Err(anyhow!(
                        "Invalid filename '{}': absolute paths not allowed",
                        filename
                    ));
                }

                let file_path = self.workspace_path.join(filename);

                // SECURITY: Verify the resolved path is still within workspace
                // Use canonicalize on the parent (which must exist) and check containment
                if let Some(parent) = file_path.parent() {
                    std::fs::create_dir_all(parent)?;
                    // Canonicalize the parent directory and verify it's within workspace
                    if let Ok(canonical_parent) = parent.canonicalize() {
                        if let Ok(canonical_workspace) = self.workspace_path.canonicalize() {
                            if !canonical_parent.starts_with(&canonical_workspace) {
                                return Err(anyhow!(
                                    "Invalid filename '{}': resolved path escapes sandbox workspace",
                                    filename
                                ));
                            }
                        }
                    }
                }
                std::fs::write(&file_path, content)?;
            }
        }

        // Write code to file
        let script_filename = format!("script_{}.{}", &self.id[..8], runner.extension); // utf8-safe: uuid hex
        let script_path = self.workspace_path.join(&script_filename);
        std::fs::write(&script_path, &config.code)?;

        // Build an argument-only process launch. The default path is wrapped in
        // Seatbelt/bubblewrap so network denial is enforced by the OS rather
        // than advisory proxy variables.
        let mut cmd = build_execution_command(
            &runner,
            &script_path,
            &self.workspace_path,
            config.allow_network,
        )?;
        cmd.current_dir(&self.workspace_path);

        cmd.env_clear();
        cmd.envs(sandbox_child_env(&self.workspace_path, &config));

        // Set up stdio
        cmd.stdout(Stdio::piped());
        cmd.stderr(Stdio::piped());
        cmd.stdin(if config.stdin.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        });

        // Kill process on drop
        cmd.kill_on_drop(true);

        // Spawn the process
        let mut child = cmd.spawn().map_err(|e| {
            anyhow!(
                "Failed to spawn {} process: {}. Is {} installed and in PATH?",
                config.language,
                e,
                runner.command
            )
        })?;

        // Track the process
        if let Some(pid) = child.id() {
            self.active_processes.lock().await.push(pid);
        }

        // Handle stdin if provided
        if let Some(stdin_data) = &config.stdin {
            if let Some(mut stdin) = child.stdin.take() {
                stdin.write_all(stdin_data.as_bytes()).await?;
                drop(stdin); // Close stdin to signal EOF
            }
        }

        // Calculate timeout
        let timeout = Duration::from_secs(
            config
                .timeout_secs
                .unwrap_or(DEFAULT_TIMEOUT_SECS)
                .min(MAX_TIMEOUT_SECS),
        );

        // Capture output with timeout
        let output_result = self.capture_output_with_timeout(&mut child, timeout).await;

        // Calculate execution time
        result.execution_time_ms = start_time.elapsed().as_millis() as u64;

        // Remove from active processes
        if let Some(pid) = child.id() {
            self.active_processes.lock().await.retain(|&p| p != pid);
        }

        // Clean up script file
        let _ = std::fs::remove_file(&script_path);

        match output_result {
            Ok((stdout, stderr, exit_code, timed_out)) => {
                result.stdout = stdout.clone();
                result.stderr = stderr.clone();
                result.output = if stderr.is_empty() {
                    stdout
                } else if stdout.is_empty() {
                    stderr
                } else {
                    format!("{}\n{}", stdout, stderr)
                };
                result.exit_code = exit_code;
                result.timed_out = timed_out;
                result.success = !timed_out && exit_code == Some(0);

                if timed_out {
                    result.error = Some(format!(
                        "Execution timed out after {} seconds",
                        timeout.as_secs()
                    ));
                } else if exit_code != Some(0) {
                    result.error = Some(format!(
                        "Process exited with code {}",
                        exit_code
                            .map(|c| c.to_string())
                            .unwrap_or_else(|| "unknown".to_string())
                    ));
                }
            }
            Err(e) => {
                result.error = Some(e.to_string());
            }
        }

        Ok(result)
    }

    /// Capture output from a child process with timeout
    async fn capture_output_with_timeout(
        &self,
        child: &mut Child,
        timeout: Duration,
    ) -> Result<(String, String, Option<i32>, bool)> {
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        let stdout_handle = tokio::spawn(async move {
            let mut output = String::new();
            if let Some(stdout) = stdout {
                let mut reader = BufReader::new(stdout);
                let mut line = String::new();
                loop {
                    match reader.read_line(&mut line).await {
                        Ok(0) => break,
                        Ok(_) => {
                            output.push_str(&line);
                            line.clear();
                        }
                        Err(e) => {
                            tracing::warn!("Error reading sandbox stdout: {e}");
                            break;
                        }
                    }
                }
            }
            output
        });

        let stderr_handle = tokio::spawn(async move {
            let mut output = String::new();
            if let Some(stderr) = stderr {
                let mut reader = BufReader::new(stderr);
                let mut line = String::new();
                loop {
                    match reader.read_line(&mut line).await {
                        Ok(0) => break,
                        Ok(_) => {
                            output.push_str(&line);
                            line.clear();
                        }
                        Err(e) => {
                            tracing::warn!("Error reading sandbox stderr: {e}");
                            break;
                        }
                    }
                }
            }
            output
        });

        // Wait for process with timeout
        let wait_result = tokio::time::timeout(timeout, child.wait()).await;

        let (exit_code, timed_out) = match wait_result {
            Ok(Ok(status)) => (status.code(), false),
            Ok(Err(_)) => (None, false),
            Err(_) => {
                // Timeout - kill the process
                let _ = child.kill().await;
                (None, true)
            }
        };

        // Collect output (with a short timeout to avoid hanging)
        let stdout_result = match tokio::time::timeout(Duration::from_secs(1), stdout_handle).await
        {
            Ok(Ok(output)) => output,
            Ok(Err(e)) => {
                tracing::warn!("Sandbox stdout collection task panicked: {e}");
                String::new()
            }
            Err(_) => {
                tracing::warn!("Sandbox stdout collection timed out, output may be truncated");
                String::new()
            }
        };

        let stderr_result = match tokio::time::timeout(Duration::from_secs(1), stderr_handle).await
        {
            Ok(Ok(output)) => output,
            Ok(Err(e)) => {
                tracing::warn!("Sandbox stderr collection task panicked: {e}");
                String::new()
            }
            Err(_) => {
                tracing::warn!("Sandbox stderr collection timed out, output may be truncated");
                String::new()
            }
        };

        Ok((stdout_result, stderr_result, exit_code, timed_out))
    }

    /// Kill all active processes in this sandbox.
    ///
    /// Before sending SIGKILL, verifies that the PID still belongs to a child
    /// process we spawned (guards against recycled-PID kills on Unix).
    pub async fn kill_all_processes(&self) -> Result<usize> {
        let pids = self.active_processes.lock().await.clone();
        let mut killed = 0;

        for pid in pids {
            #[cfg(unix)]
            {
                // Verify the process still exists and belongs to us by sending
                // signal 0 (no-op probe). If it returns an error (ESRCH = no
                // such process, EPERM = not our process) we skip the kill to
                // avoid hitting a recycled PID.
                #[allow(unsafe_code)]
                let probe = unsafe { libc::kill(pid as i32, 0) };
                if probe != 0 {
                    tracing::debug!(
                        "[Sandbox] PID {} no longer valid (probe failed), skipping kill",
                        pid
                    );
                    continue;
                }

                #[allow(unsafe_code)]
                unsafe {
                    libc::kill(pid as i32, libc::SIGKILL);
                }
            }
            #[cfg(windows)]
            {
                // Use Windows API to terminate process
                use std::process::Command as StdCommand;
                let _ = StdCommand::new("taskkill")
                    .args(["/F", "/PID", &pid.to_string()])
                    .output();
            }
            killed += 1;
        }

        self.active_processes.lock().await.clear();
        Ok(killed)
    }

    /// Clean up the sandbox workspace
    pub fn cleanup(&self) -> Result<()> {
        if self.workspace_path.exists() {
            std::fs::remove_dir_all(&self.workspace_path)?;
        }
        Ok(())
    }
}

/// Manages sandbox lifecycle and provides isolated execution environments
pub struct SandboxManager {
    active_sandboxes: Arc<Mutex<Vec<Sandbox>>>,
    base_path: PathBuf,
}

impl SandboxManager {
    /// Create a new SandboxManager whose executions each get a private
    /// folder under this user's own runtime folder, or its cache folder.
    pub fn new() -> Result<Self> {
        let user_folder = private_user_folder()?;
        Self::within(&user_folder)
    }

    /// A manager keeping its executions in [`CODE_EXECUTION_FOLDER`] inside
    /// `user_folder`, which must be a folder only this user can write.
    fn within(user_folder: &Path) -> Result<Self> {
        let base_path = private_folder(&user_folder.join(CODE_EXECUTION_FOLDER), false)?;
        Ok(Self {
            active_sandboxes: Arc::new(Mutex::new(Vec::new())),
            base_path,
        })
    }

    /// Create a new sandbox for code execution
    pub async fn create_sandbox(&self, use_git_worktree: bool) -> Result<Sandbox> {
        let sandbox_id = Uuid::new_v4().to_string();
        let workspace_path = private_folder(&self.base_path.join(&sandbox_id), true)?;

        let sandbox = Sandbox {
            id: sandbox_id.clone(),
            workspace_path: workspace_path.clone(),
            git_worktree: use_git_worktree,
            isolated: true,
            active_processes: Arc::new(Mutex::new(Vec::new())),
        };

        if use_git_worktree {
            self.setup_git_worktree(&workspace_path, &sandbox_id)
                .await?;
        }

        let mut sandboxes = self.active_sandboxes.lock().await;
        sandboxes.push(sandbox.clone());

        tracing::info!("[SandboxManager] Created sandbox: {}", sandbox_id);

        Ok(sandbox)
    }

    /// Create a temporary sandbox for a single execution
    pub async fn create_temp_sandbox(&self) -> Result<Sandbox> {
        let sandbox = self.create_sandbox(false).await?;
        Ok(sandbox)
    }

    /// Execute code in a temporary sandbox (creates, executes, and cleans up)
    pub async fn execute_code(&self, config: ExecutionConfig) -> Result<CodeExecutionResult> {
        let sandbox = self.create_temp_sandbox().await?;

        let result = sandbox.execute_code(config).await;

        // Always clean up, even if execution failed
        if let Err(e) = self.cleanup_sandbox(&sandbox).await {
            tracing::warn!("[SandboxManager] Failed to cleanup sandbox: {}", e);
        }

        result
    }

    async fn setup_git_worktree(&self, workspace_path: &Path, sandbox_id: &str) -> Result<()> {
        let current_dir = std::env::current_dir()?;
        let workspace_path = workspace_path.to_path_buf();
        let sandbox_id_clone = sandbox_id.to_string();

        if !self.is_git_repo(&current_dir).await? {
            tracing::warn!("[SandboxManager] Not in git repo, skipping worktree");
            return Ok(());
        }

        tauri::async_runtime::spawn_blocking(move || {
            let repo = git2::Repository::open(&current_dir)
                .map_err(|e| anyhow!("Failed to open repo: {}", e))?;
            let branch_name = format!("sandbox/{}", sandbox_id_clone);

            let opts = git2::WorktreeAddOptions::new();
            repo.worktree(&branch_name, &workspace_path, Some(&opts))
                .map_err(|e| anyhow!("Failed to create worktree: {}", e))?;

            Ok::<(), anyhow::Error>(())
        })
        .await
        .map_err(|e| anyhow!("Task join error: {}", e))??;

        tracing::info!(
            "[SandboxManager] Git worktree created: sandbox/{}",
            sandbox_id
        );

        Ok(())
    }

    async fn is_git_repo(&self, path: &Path) -> Result<bool> {
        let path = path.to_path_buf();
        tauri::async_runtime::spawn_blocking(move || git2::Repository::discover(&path).is_ok())
            .await
            .map_err(|e| anyhow!("Task join error: {}", e))
    }

    /// Clean up a specific sandbox
    pub async fn cleanup_sandbox(&self, sandbox: &Sandbox) -> Result<()> {
        tracing::info!("[SandboxManager] Cleaning up sandbox: {}", sandbox.id);

        // Kill any running processes
        if let Err(e) = sandbox.kill_all_processes().await {
            tracing::warn!("[SandboxManager] Failed to kill processes: {}", e);
        }

        if sandbox.git_worktree {
            self.remove_git_worktree(&sandbox.workspace_path, &sandbox.id)
                .await?;
        }

        // Clean up workspace directory
        if sandbox.workspace_path.exists() {
            // Try multiple times in case of locked files
            for attempt in 0..3 {
                match std::fs::remove_dir_all(&sandbox.workspace_path) {
                    Ok(_) => break,
                    Err(e) if attempt < 2 => {
                        tracing::debug!(
                            "[SandboxManager] Cleanup attempt {} failed: {}, retrying...",
                            attempt + 1,
                            e
                        );
                        tokio::time::sleep(Duration::from_millis(100)).await;
                    }
                    Err(e) => {
                        tracing::warn!(
                            "[SandboxManager] Failed to remove sandbox directory after retries: {}",
                            e
                        );
                    }
                }
            }
        }

        let mut sandboxes = self.active_sandboxes.lock().await;
        sandboxes.retain(|s| s.id != sandbox.id);

        Ok(())
    }

    async fn remove_git_worktree(&self, _workspace_path: &PathBuf, sandbox_id: &str) -> Result<()> {
        let current_dir = std::env::current_dir()?;
        let sandbox_id = sandbox_id.to_string();

        tauri::async_runtime::spawn_blocking(move || {
            let repo = git2::Repository::open(&current_dir)
                .map_err(|e| anyhow!("Failed to open repo: {}", e))?;
            let worktree_name = format!("sandbox/{}", sandbox_id);

            if let Ok(wt) = repo.find_worktree(&worktree_name) {
                wt.prune(None)
                    .map_err(|e| anyhow!("Failed to prune worktree: {}", e))?;
            }

            if let Ok(mut branch) = repo.find_branch(&worktree_name, git2::BranchType::Local) {
                branch
                    .delete()
                    .map_err(|e| anyhow!("Failed to delete branch: {}", e))?;
            }

            Ok::<(), anyhow::Error>(())
        })
        .await
        .map_err(|e| anyhow!("Task join error: {}", e))??;

        Ok(())
    }
}

/// The user's own folder that holds [`CODE_EXECUTION_FOLDER`]: the runtime
/// folder when the system gives one that only this user can reach, otherwise
/// the cache folder. Never the shared temporary folder, where another account
/// can create the name first.
fn private_user_folder() -> Result<PathBuf> {
    if let Some(runtime) = dirs::runtime_dir() {
        if user_only_folder(&runtime, 0o077).is_ok() {
            return Ok(runtime);
        }
    }
    let cache =
        dirs::cache_dir().ok_or_else(|| anyhow!("no cache folder is known for this user"))?;
    std::fs::create_dir_all(&cache)
        .map_err(|e| anyhow!("failed to create {}: {e}", cache.display()))?;
    user_only_folder(&cache, 0o022)?;
    Ok(cache)
}

/// Refuses `folder` unless it is a real folder, not a link, owned by this
/// user, with none of the `refused_bits` of its mode set.
fn user_only_folder(folder: &Path, refused_bits: u32) -> Result<()> {
    let metadata = std::fs::symlink_metadata(folder)
        .map_err(|e| anyhow!("failed to read {}: {e}", folder.display()))?;
    if !metadata.file_type().is_dir() {
        return Err(anyhow!("{} is not a folder", folder.display()));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if metadata.uid() != current_uid() {
            return Err(anyhow!(
                "{} belongs to another account, so code execution does not use it",
                folder.display()
            ));
        }
        if metadata.mode() & refused_bits != 0 {
            return Err(anyhow!(
                "{} can be written by other accounts, so code execution does not use it",
                folder.display()
            ));
        }
    }
    #[cfg(not(unix))]
    let _ = refused_bits;
    Ok(())
}

/// `folder` made private to this user (mode 0700) and returned as it
/// resolves. With `fresh` it must not exist yet; otherwise an existing one is
/// kept only when it is a real folder this user owns, and its mode is
/// tightened before anything is created inside it.
fn private_folder(folder: &Path, fresh: bool) -> Result<PathBuf> {
    #[cfg(unix)]
    let builder = {
        use std::os::unix::fs::DirBuilderExt;
        let mut builder = std::fs::DirBuilder::new();
        builder.mode(0o700);
        builder
    };
    #[cfg(not(unix))]
    let builder = std::fs::DirBuilder::new();
    match builder.create(folder) {
        Ok(()) => {}
        Err(e) if !fresh && e.kind() == std::io::ErrorKind::AlreadyExists => {}
        Err(e) => return Err(anyhow!("failed to create {}: {e}", folder.display())),
    }
    user_only_folder(folder, 0)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::{MetadataExt, PermissionsExt};
        let mode = std::fs::symlink_metadata(folder)?.mode();
        if mode & 0o077 != 0 {
            std::fs::set_permissions(folder, std::fs::Permissions::from_mode(0o700))
                .map_err(|e| anyhow!("failed to restrict {}: {e}", folder.display()))?;
        }
    }
    folder
        .canonicalize()
        .map_err(|e| anyhow!("failed to resolve {}: {e}", folder.display()))
}

#[cfg(unix)]
#[allow(unsafe_code)]
fn current_uid() -> u32 {
    unsafe { libc::geteuid() }
}

impl Drop for SandboxManager {
    fn drop(&mut self) {
        tracing::info!("[SandboxManager] Dropping sandbox manager");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[tokio::test]
    async fn test_sandbox_creation() {
        let manager = SandboxManager::new().unwrap();
        let sandbox = manager.create_sandbox(false).await.unwrap();

        assert!(sandbox.workspace_path.exists());
        assert!(!sandbox.id.is_empty());

        manager.cleanup_sandbox(&sandbox).await.unwrap();
        assert!(!sandbox.workspace_path.exists());
    }

    #[tokio::test]
    async fn test_python_execution() {
        let manager = SandboxManager::new().unwrap();

        let config = ExecutionConfig {
            language: "python".to_string(),
            code: "print('Hello from Python!')".to_string(),
            allow_network: true,
            ..Default::default()
        };

        let result = manager.execute_code(config).await;

        // Skip test if Python is not installed
        if let Err(e) = &result {
            if e.to_string().contains("Is python") {
                return;
            }
        }

        let result = result.unwrap();
        assert!(result.success);
        assert!(result.stdout.contains("Hello from Python!"));
        assert_eq!(result.exit_code, Some(0));
    }

    #[tokio::test]
    async fn test_timeout() {
        let manager = SandboxManager::new().unwrap();

        let config = ExecutionConfig {
            language: "python".to_string(),
            code: "import time; time.sleep(10)".to_string(),
            timeout_secs: Some(1),
            allow_network: true,
            ..Default::default()
        };

        let result = manager.execute_code(config).await;

        // Skip test if Python is not installed
        if let Err(e) = &result {
            if e.to_string().contains("Is python") {
                return;
            }
        }

        let result = result.unwrap();
        assert!(!result.success);
        assert!(result.timed_out);
    }

    #[tokio::test]
    async fn test_stderr_capture() {
        let manager = SandboxManager::new().unwrap();

        let config = ExecutionConfig {
            language: "python".to_string(),
            code: "import sys; sys.stderr.write('Error message\\n'); sys.exit(1)".to_string(),
            allow_network: true,
            ..Default::default()
        };

        let result = manager.execute_code(config).await;

        // Skip test if Python is not installed
        if let Err(e) = &result {
            if e.to_string().contains("Is python") {
                return;
            }
        }

        let result = result.unwrap();
        assert!(!result.success);
        assert!(result.stderr.contains("Error message"));
        assert_eq!(result.exit_code, Some(1));
    }

    #[tokio::test]
    async fn test_stdin_input() {
        let manager = SandboxManager::new().unwrap();

        let config = ExecutionConfig {
            language: "python".to_string(),
            code: "name = input(); print(f'Hello, {name}!')".to_string(),
            stdin: Some("World".to_string()),
            allow_network: true,
            ..Default::default()
        };

        let result = manager.execute_code(config).await;

        // Skip test if Python is not installed
        if let Err(e) = &result {
            if e.to_string().contains("Is python") {
                return;
            }
        }

        let result = result.unwrap();
        assert!(result.success);
        assert!(result.stdout.contains("Hello, World!"));
    }

    #[tokio::test]
    async fn test_unsupported_language() {
        let manager = SandboxManager::new().unwrap();

        let config = ExecutionConfig {
            language: "unsupported_lang".to_string(),
            code: "some code".to_string(),
            ..Default::default()
        };

        let result = manager.execute_code(config).await;
        assert!(result.is_err());
        assert!(result
            .unwrap_err()
            .to_string()
            .contains("Unsupported language"));
    }

    #[tokio::test]
    async fn test_path_traversal_blocked() {
        let manager = SandboxManager::new().unwrap();

        // Test 1: Block ".." in filename
        let mut files = HashMap::new();
        files.insert("../../../etc/passwd".to_string(), "malicious".to_string());

        let config = ExecutionConfig {
            language: "python".to_string(),
            code: "print('test')".to_string(),
            files: Some(files),
            ..Default::default()
        };

        let result = manager.execute_code(config).await;
        assert!(result.is_err());
        assert!(result
            .unwrap_err()
            .to_string()
            .contains("path traversal sequences"));

        // Test 2: Block absolute paths
        let mut files2 = HashMap::new();
        files2.insert("/etc/passwd".to_string(), "malicious".to_string());

        let config2 = ExecutionConfig {
            language: "python".to_string(),
            code: "print('test')".to_string(),
            files: Some(files2),
            ..Default::default()
        };

        let result2 = manager.execute_code(config2).await;
        assert!(result2.is_err());
        assert!(result2
            .unwrap_err()
            .to_string()
            .contains("absolute paths not allowed"));

        // Test 3: Allow valid relative paths
        let mut files3 = HashMap::new();
        files3.insert(
            "subdir/valid_file.txt".to_string(),
            "safe content".to_string(),
        );

        let config3 = ExecutionConfig {
            language: "python".to_string(),
            code: "print(open('subdir/valid_file.txt').read())".to_string(),
            files: Some(files3),
            allow_network: true,
            ..Default::default()
        };

        let result3 = manager.execute_code(config3).await;
        // Skip if Python not installed
        if let Ok(res) = result3 {
            assert!(res.success);
            assert!(res.stdout.contains("safe content"));
        }
    }

    #[test]
    fn network_enabled_execution_uses_the_language_runner_directly() {
        let runner = LanguageRunner::for_language("python").unwrap();
        let script = Path::new("/tmp/agi-sandbox/script.py");
        let workspace = Path::new("/tmp/agi-sandbox");
        let cmd = build_execution_command(&runner, script, workspace, true).unwrap();
        let std_cmd = cmd.as_std();

        assert_eq!(
            std_cmd.get_program(),
            std::ffi::OsStr::new(if cfg!(windows) { "python" } else { "python3" })
        );
        let args = std_cmd.get_args().collect::<Vec<_>>();
        assert_eq!(args.last().copied(), Some(script.as_os_str()));
    }

    /// The offline launch for a fresh sandbox of `manager`, as the arguments
    /// the launcher gets.
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    async fn offline_launch(manager: &SandboxManager) -> (Sandbox, Result<Vec<String>>) {
        let sandbox = manager.create_sandbox(false).await.unwrap();
        let runner = LanguageRunner::for_language("python").unwrap();
        let script = sandbox.workspace_path.join("script.py");
        let args =
            build_execution_command(&runner, &script, &sandbox.workspace_path, false).map(|cmd| {
                cmd.as_std()
                    .get_args()
                    .map(|arg| arg.to_string_lossy().into_owned())
                    .collect()
            });
        (sandbox, args)
    }

    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn the_offline_profile_denies_by_default_and_lists_mach_services() {
        let manager = SandboxManager::new().unwrap();
        let (sandbox, args) = offline_launch(&manager).await;
        let args = args.unwrap();
        manager.cleanup_sandbox(&sandbox).await.unwrap();

        assert_eq!(args[0], "-p");
        let profile = &args[1];
        assert!(profile.contains("(deny default)"), "{profile}");
        assert!(!profile.contains("(allow default)"), "{profile}");
        assert!(!profile.contains("(allow network"), "{profile}");
        let lookups: Vec<&str> = profile
            .match_indices("(allow mach-lookup")
            .map(|(at, _)| &profile[at..])
            .collect();
        assert!(!lookups.is_empty(), "{profile}");
        for rule in lookups {
            let body = &rule["(allow mach-lookup".len()..rule.find(")\n").unwrap()];
            assert!(
                body.trim().starts_with("(global-name \""),
                "every mach-lookup names its services: {rule}"
            );
        }
        for service in [
            "com.apple.coreservices.launchservicesd",
            "com.apple.lsd.mapdb",
            "com.apple.xpc.launchd",
            "global-name-regex",
            "global-name-prefix",
        ] {
            assert!(
                !profile.contains(service),
                "{service} is reachable: {profile}"
            );
        }
        let workspace = sandbox.workspace_path.to_string_lossy();
        assert!(profile.contains(&format!("(allow file-write* (subpath \"{workspace}\"))")));
        assert!(args.iter().any(|arg| arg == &format!("TMPDIR={workspace}")));
        assert_eq!(
            args.last().map(String::as_str),
            Some(
                sandbox
                    .workspace_path
                    .join("script.py")
                    .to_string_lossy()
                    .as_ref()
            )
        );
    }

    #[cfg(target_os = "linux")]
    #[tokio::test]
    async fn the_linux_launch_mounts_no_run_or_home() {
        let manager = SandboxManager::new().unwrap();
        let (sandbox, args) = offline_launch(&manager).await;
        manager.cleanup_sandbox(&sandbox).await.unwrap();
        let args = match args {
            Ok(args) => args,
            Err(error) => {
                assert!(
                    error.to_string().contains("requires Linux Bubblewrap"),
                    "{error}"
                );
                return;
            }
        };
        assert!(args.iter().any(|arg| arg == "--unshare-net"));
        assert!(args.iter().any(|arg| arg == "--die-with-parent"));
        assert!(args.windows(2).any(|op| op == ["--tmpfs", "/tmp"]));
        let workspace = sandbox.workspace_path.to_string_lossy().into_owned();
        assert!(args
            .windows(3)
            .any(|op| op[0] == "--bind" && op[1] == workspace && op[2] == workspace));

        let sockets_and_home: Vec<PathBuf> = [
            Some(PathBuf::from("/run/dbus/system_bus_socket")),
            Some(PathBuf::from("/var/run/docker.sock")),
            dirs::runtime_dir().map(|dir| dir.join("bus")),
            dirs::home_dir(),
        ]
        .into_iter()
        .flatten()
        .collect();
        for op in args.windows(3) {
            if !matches!(op[0].as_str(), "--bind" | "--ro-bind" | "--dev-bind") {
                continue;
            }
            let destination = Path::new(&op[2]);
            for reached in &sockets_and_home {
                assert!(
                    !reached.starts_with(destination),
                    "{} mounts {}: {args:?}",
                    destination.display(),
                    reached.display()
                );
            }
        }
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn each_execution_folder_is_new_and_private_to_this_user() {
        use std::os::unix::fs::{MetadataExt, PermissionsExt};
        let user_folder = tempfile::tempdir().unwrap();
        let manager = SandboxManager::within(user_folder.path()).unwrap();
        let first = manager.create_sandbox(false).await.unwrap();
        let second = manager.create_sandbox(false).await.unwrap();
        assert_ne!(first.workspace_path, second.workspace_path);
        for folder in [
            &manager.base_path,
            &first.workspace_path,
            &second.workspace_path,
        ] {
            let metadata = std::fs::symlink_metadata(folder).unwrap();
            assert!(metadata.is_dir());
            assert_eq!(metadata.uid(), current_uid());
            assert_eq!(metadata.mode() & 0o777, 0o700, "{}", folder.display());
        }
        let temp = std::env::temp_dir();
        let temp = temp.canonicalize().unwrap_or(temp);
        let default_base = SandboxManager::new().unwrap().base_path.clone();
        assert!(
            !default_base.starts_with(&temp),
            "{} is in the shared temporary folder",
            default_base.display()
        );

        let loose = tempfile::tempdir().unwrap();
        let shared = loose.path().join(CODE_EXECUTION_FOLDER);
        std::fs::create_dir(&shared).unwrap();
        std::fs::set_permissions(&shared, std::fs::Permissions::from_mode(0o777)).unwrap();
        let manager = SandboxManager::within(loose.path()).unwrap();
        let mode = std::fs::symlink_metadata(&manager.base_path)
            .unwrap()
            .mode();
        assert_eq!(mode & 0o777, 0o700, "a loose folder is closed before use");
    }

    #[cfg(unix)]
    #[test]
    fn an_execution_folder_someone_planted_as_a_link_is_refused() {
        let user_folder = tempfile::tempdir().unwrap();
        let elsewhere = tempfile::tempdir().unwrap();
        std::os::unix::fs::symlink(
            elsewhere.path(),
            user_folder.path().join(CODE_EXECUTION_FOLDER),
        )
        .unwrap();
        let error = SandboxManager::within(user_folder.path())
            .err()
            .expect("a link in place of the folder is never followed");
        assert!(error.to_string().contains("is not a folder"), "{error}");

        let base = tempfile::tempdir().unwrap();
        let base = base.path().canonicalize().unwrap();
        let taken = base.join("taken");
        std::fs::create_dir(&taken).unwrap();
        assert!(
            private_folder(&taken, true).is_err(),
            "an execution folder that already exists is never reused"
        );
        if current_uid() != 0 {
            assert!(
                user_only_folder(Path::new("/"), 0o022).is_err(),
                "a folder another account owns is refused"
            );
        }
    }

    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn network_disabled_execution_blocks_outbound_socket_connects() {
        let manager = SandboxManager::new().unwrap();
        let config = ExecutionConfig {
            language: "python".to_string(),
            code: "import socket; print(socket.socket().connect_ex(('127.0.0.1', 9)))".to_string(),
            ..Default::default()
        };

        let result = manager.execute_code(config).await.unwrap();
        assert!(result.success, "{}", result.stderr);
        assert_eq!(result.stdout.trim(), "1");
    }

    /// Runs `code` with python offline in the sandbox, and with the network
    /// allowed, which runs it unconfined, so each test shows its probe works.
    #[cfg(target_os = "macos")]
    async fn offline_and_unconfined(code: &str) -> (CodeExecutionResult, CodeExecutionResult) {
        let manager = SandboxManager::new().unwrap();
        let run = |allow_network| ExecutionConfig {
            language: "python".to_string(),
            code: code.to_string(),
            allow_network,
            ..Default::default()
        };
        let offline = manager.execute_code(run(false)).await.unwrap();
        let unconfined = manager.execute_code(run(true)).await.unwrap();
        (offline, unconfined)
    }

    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn offline_code_cannot_reach_launch_services() {
        let code = "import ctypes\n\
                    lib = ctypes.CDLL(None)\n\
                    port = ctypes.c_uint(0)\n\
                    print(lib.bootstrap_look_up(ctypes.c_uint.in_dll(lib, 'bootstrap_port'), \
                    b'com.apple.coreservices.launchservicesd', ctypes.byref(port)))";
        let (offline, unconfined) = offline_and_unconfined(code).await;
        assert_eq!(unconfined.stdout.trim(), "0", "{}", unconfined.stderr);
        assert!(offline.success, "{}", offline.stderr);
        assert_ne!(
            offline.stdout.trim(),
            "0",
            "LaunchServices answered the sandbox"
        );
    }

    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn offline_code_cannot_read_a_file_outside_its_folder() {
        let outside = tempfile::tempdir().unwrap();
        let secret = outside.path().join("secret.txt");
        std::fs::write(&secret, "outside-the-sandbox").unwrap();
        let code = format!(
            "try:\n    print(open({:?}).read())\nexcept PermissionError:\n    print('denied')",
            secret.to_string_lossy()
        );
        let (offline, unconfined) = offline_and_unconfined(&code).await;
        assert_eq!(
            unconfined.stdout.trim(),
            "outside-the-sandbox",
            "{}",
            unconfined.stderr
        );
        assert!(offline.success, "{}", offline.stderr);
        assert_eq!(offline.stdout.trim(), "denied");
    }

    #[test]
    fn sandbox_child_env_is_limited_to_the_minimal_allowlist() {
        let mut env_vars = HashMap::new();
        env_vars.insert("SAFE_TOKEN".to_string(), "ok".to_string());
        env_vars.insert("LD_PRELOAD".to_string(), "/tmp/evil.so".to_string());
        env_vars.insert("PATH".to_string(), "/tmp/evil".to_string());

        let env = sandbox_child_env(
            Path::new("/tmp/agi-sandbox"),
            &ExecutionConfig {
                env_vars: Some(env_vars),
                ..Default::default()
            },
        );

        assert_eq!(
            env.get("HOME").map(String::as_str),
            Some("/tmp/agi-sandbox")
        );
        assert_eq!(
            env.get("TMPDIR").map(String::as_str),
            Some("/tmp/agi-sandbox")
        );
        assert_eq!(env.get("SAFE_TOKEN").map(String::as_str), Some("ok"));
        assert_eq!(env.get("OFFLINE").map(String::as_str), Some("1"));
        assert!(!env.contains_key("LD_PRELOAD"));
        assert_ne!(env.get("PATH").map(String::as_str), Some("/tmp/evil"));

        #[cfg(windows)]
        let platform_allowed: &[&str] = WINDOWS_REQUIRED_ENV_VARS;
        #[cfg(not(windows))]
        let platform_allowed: &[&str] = &[];

        let allowed: Vec<&str> = [
            &[
                "HOME",
                "PATH",
                "TMPDIR",
                "TEMP",
                "TMP",
                "OFFLINE",
                "npm_config_offline",
                "PIP_NO_INDEX",
                "SAFE_TOKEN",
            ][..],
            platform_allowed,
        ]
        .concat();

        for key in env.keys() {
            assert!(
                allowed.contains(&key.as_str()),
                "unexpected sandbox env var {key}"
            );
        }
    }

    fn env_key_set(stdout: &str) -> HashSet<String> {
        stdout
            .lines()
            .map(str::trim)
            .filter(|line| !line.is_empty())
            .map(str::to_string)
            .collect()
    }

    #[tokio::test]
    async fn sandboxed_code_never_inherits_the_parent_process_environment() {
        let dump_env = "import os\nfor key in sorted(os.environ):\n    print(key)";
        let config = ExecutionConfig {
            language: "python".to_string(),
            code: dump_env.to_string(),
            allow_network: true,
            ..Default::default()
        };

        // Interpreter shims add their own variables (on macOS the CoreFoundation
        // and xcrun ones), so the baseline is measured from an explicitly cleared
        // launch of the same runner rather than hardcoded.
        let runner = LanguageRunner::for_language(&config.language).unwrap();
        let baseline = std::process::Command::new(&runner.command)
            .args(&runner.args)
            .arg("-c")
            .arg(dump_env)
            .env_clear()
            .envs(sandbox_child_env(Path::new("/tmp"), &config))
            .output();
        let baseline = match baseline {
            Ok(output) if output.status.success() => output,
            _ => return,
        };
        let permitted = env_key_set(&String::from_utf8_lossy(&baseline.stdout));

        let manager = SandboxManager::new().unwrap();
        let result = match manager.execute_code(config).await {
            Ok(result) => result,
            Err(error) if error.to_string().contains("Is python") => return,
            Err(error) => panic!("{error}"),
        };
        assert!(result.success, "{}", result.stderr);

        let child_keys = env_key_set(&result.stdout);
        assert!(child_keys.contains("HOME"), "{}", result.stdout);
        assert!(child_keys.contains("PATH"), "{}", result.stdout);
        assert!(
            std::env::vars().any(|(key, _)| !permitted.contains(&key)),
            "parent process holds no extra env vars, test would be vacuous"
        );

        for key in &child_keys {
            assert!(
                permitted.contains(key),
                "sandboxed child inherited ambient env var {key}"
            );
        }
    }
}
