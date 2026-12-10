/**
 * The AGI CLI reads which AGI service it talks to from two variables: the bare
 * web origin (account, usage, models) and the device-grant base, which is that
 * origin plus `/api`. The CLI only accepts an agiworkforce.com host or a
 * loopback server, the same set the extension validates, so a value that
 * reaches here is one the CLI will honour.
 */
export const CLI_API_BASE_VARIABLE = 'AGIWORKFORCE_API_BASE';
export const CLI_AUTH_BASE_VARIABLE = 'AGI_AUTH_BASE';

/**
 * The variables, and the environment a CLI process the extension starts runs in. The service the
 * editor is signed in to (the `agiWorkforce.apiEndpoint` setting) is the one the
 * agent must use, so both variables are set from it and win over any value
 * inherited from the editor's own environment.
 */
export function cliServiceVariables(serviceOrigin: string): Record<string, string> {
  const origin = new URL(serviceOrigin).origin;
  return {
    [CLI_API_BASE_VARIABLE]: origin,
    [CLI_AUTH_BASE_VARIABLE]: `${origin}/api`,
  };
}

export function cliEnvironment(
  inherited: NodeJS.ProcessEnv,
  serviceOrigin: string | undefined,
): NodeJS.ProcessEnv {
  if (serviceOrigin === undefined || serviceOrigin === '') return inherited;
  return { ...inherited, ...cliServiceVariables(serviceOrigin) };
}
