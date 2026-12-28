import { planLimitOfResponse, planLimitSentence } from '@agiworkforce/cloud-contracts';

/** The error of a request that was refused: a used-up allowance in the server's words, else `fallback`. */
export async function refusedRequestError(response: Response, fallback: string): Promise<Error> {
  const limit = await planLimitOfResponse(response);
  return Object.assign(new Error(limit ? planLimitSentence(limit) : fallback), {
    status: response.status,
  });
}
