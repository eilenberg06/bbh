// The pages under /brand/standalone/source are rendered as documents to be shown somewhere else
// (an artifact in Claude, a file on disk): no script is sent with them, and all their CSS is
// inside the document. They are handed out through the endpoints one level up, which remove the
// last reference to this server.
export const csr = false;
