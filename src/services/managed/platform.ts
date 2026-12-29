export const deviceServicesAvailable: boolean = false;

export interface AccountBridge {
  appProof(
    url: string,
    method: string,
    authorization: string,
    requestID: string,
    body: string,
  ): Promise<Record<string, string>>;
  storeEnvironment?(refresh: boolean): Promise<'sandbox' | 'production' | null>;
  signIn(nonce: string): Promise<string | null>;
  confirmAccountDeletion?(
    nonce: string,
  ): Promise<{ identityToken: string; authorizationCode: string } | null>;
  newRequestID(): string;
}

export const accountBridge: AccountBridge | null = null;
