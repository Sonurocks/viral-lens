import type { NextFunction, Request, Response } from "express";

// Express 4 doesn't forward rejected promises from async handlers to the error
// middleware, so wrap them. Without this, a thrown error (e.g. a Gemini outage)
// would leave the request hanging instead of returning a 500.
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}
