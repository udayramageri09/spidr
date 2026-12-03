import type { NextFunction, Request, Response } from "express";

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

// Express 5 already forwards a rejected route-handler promise to error-handling
// middleware on its own. This wrapper is kept anyway for explicitness and so the
// pattern is portable if the project ever needs to run on Express 4 again.
export function asyncHandler(handler: Handler) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res, next).catch(next);
  };
}
