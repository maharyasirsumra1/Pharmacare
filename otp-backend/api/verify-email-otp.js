'use strict';

const { verifyEmailOtp } = require('../lib/vercel-handlers');

module.exports = verifyEmailOtp;
module.exports.default = verifyEmailOtp;
