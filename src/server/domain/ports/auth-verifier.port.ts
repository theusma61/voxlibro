export interface VerifiedUser {
  uid: string;
  email?: string;
  name?: string;
}

export interface IAuthVerifierPort {
  verifyBearerToken(authorizationHeader?: string): Promise<VerifiedUser | null>;
}
