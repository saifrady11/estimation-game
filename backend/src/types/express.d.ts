
declare global {
  namespace Express {
    interface Request {
      auth?: { userId: string; profileId: string };
    }
  }
}
export {};
