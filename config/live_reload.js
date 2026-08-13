'use strict';

module.exports = {
  // connect-livereload treats browser navigation requests as HTML based on the
  // Accept header alone. Exclude the binary certificate response so its Buffer
  // is never decoded as UTF-8 and re-encoded by that middleware.
  ignore: [/^\/certificate\/[^/?]+\/print(?:\?|$)/],
};
