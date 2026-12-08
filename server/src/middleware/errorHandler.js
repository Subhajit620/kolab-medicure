const env = require('../config/env');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  let status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
  let message = err?.message || 'Internal server error';
  let code = err?.code || 'INTERNAL_ERROR';

  if (err?.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      status = 413;
      message = 'File is too large. Maximum allowed size is 4 MB.';
      code = 'FILE_TOO_LARGE';
    } else {
      status = 400;
      message = err.message || 'Invalid file upload';
      code = err.code || 'UPLOAD_ERROR';
    }
  } else if (err?.code === 'P2025') {
    status = 404;
    message = 'Record not found';
    code = 'NOT_FOUND';
  } else if (err?.code === 'P2002') {
    status = 409;
    message = 'A conflicting record already exists';
    code = 'CONFLICT';
  } else if (err?.code === 'P2003') {
    status = 400;
    message = 'Referenced record does not exist';
    code = 'INVALID_REFERENCE';
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    message = 'Malformed JSON request body';
    code = 'BAD_JSON';
  }

  if (status >= 500) {
    // eslint-disable-next-line no-console
    console.error(err);
    if (env.nodeEnv === 'production') {
      message = 'Internal server error';
      code = 'INTERNAL_ERROR';
    }
  }

  res.status(status).json({
    error: {
      message,
      code,
    },
  });
}

module.exports = { errorHandler };
