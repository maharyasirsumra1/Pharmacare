'use strict';

const { sendEmailOtp } = require('../lib/vercel-handlers');

module.exports = sendEmailOtp;
module.exports.default = sendEmailOtp;
