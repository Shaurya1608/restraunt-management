import { AppError } from "../utils/AppError.js";

export function validate(schemas = {}) {
  return (req, _res, next) => {
    try {
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      if (schemas.query) {
        req.query = schemas.query.parse(req.query);
      }
      if (schemas.params) {
        req.params = schemas.params.parse(req.params);
      }
      return next();
    } catch (err) {
      if (err?.issues) {
        return next(
          new AppError(
            err.issues.map((i) => `${i.path.join(".") || "field"}: ${i.message}`).join("; "),
            400,
            "VALIDATION_ERROR",
            err.issues
          )
        );
      }
      return next(err);
    }
  };
}
