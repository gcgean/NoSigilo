import 'express';

declare global {
  namespace Express {
    interface Request {
      auth?: {
        userId: string;
        isAdmin: boolean;
        /** Conta admin que ainda não ativou o aplicativo autenticador. */
        adminSemAutenticador?: boolean;
      };
    }
  }
}

