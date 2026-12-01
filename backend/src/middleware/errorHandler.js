export function errorHandler(err, _req, res, _next) {
  const statusCode = err.statusCode || (err.name === "CastError" ? 400 : 500);
  const code = err.code || (statusCode === 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR");
  const message =
    statusCode === 500 && process.env.NODE_ENV === "production"
      ? "An unexpected error occurred"
      : err.message || "Unexpected server error";

  if (statusCode === 500 && process.env.NODE_ENV !== "test") {
    console.error("[ServerError]", err);
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      ...(err.details ? { details: err.details } : {})
    }
  });
}
