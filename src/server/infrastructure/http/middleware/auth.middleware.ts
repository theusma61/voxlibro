import type { NextFunction, Request, Response } from 'express';
import type { IAuthVerifierPort, VerifiedUser } from '../../../domain/ports/auth-verifier.port.js';

export interface AuthenticatedRequest extends Request {
  user?: VerifiedUser;
  clientKey: string;
}

export function createOptionalAuthMiddleware(authVerifier: IAuthVerifierPort) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const user = await authVerifier.verifyBearerToken(req.header('authorization'));
      if (user) {
        authReq.user = user;
        authReq.clientKey = `uid:${user.uid}`;
      } else {
        authReq.clientKey = `ip:${req.ip || 'unknown'}`;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
