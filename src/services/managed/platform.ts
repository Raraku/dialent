export const deviceServicesAvailable: boolean = false;

export const accountBridge: {
  signIn(nonce: string): Promise<string | null>;
  confirmAccountDeletion?(
    nonce: string,
  ): Promise<{ identityToken: string; authorizationCode: string } | null>;
  newRequestID(): string;
} | null = null;
