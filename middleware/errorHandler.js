// ============================================================
//  middleware/errorHandler.js — Global Error Handler
// ============================================================
'use strict';

const logger = require('../config/logger');

/**
 * Centralized error handler middleware
 */
function errorHandler(err, req, res, next) {
  logger.error('Unhandled error:', err.message);

  // Default error response
  const statusCode = err.statusCode || err.status || 500;
  const response = {
    success: false,
    error: process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : err.message,
  };

  if (process.env.NODE_ENV === 'development') {
    response.stack = err.stack;
  }

  res.status(statusCode).json(response);
}

module.exports = errorHandler;
