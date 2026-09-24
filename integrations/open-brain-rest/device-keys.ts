// SHA-256 digests only. A digest cannot authenticate as a device.
// Add/remove a digest and redeploy to enroll/revoke a screen. Never store raw tokens.
export const DEVICE_TOKEN_HASHES: string[] = [
  "ffccb565a0a7f437529e042da66be8bc0e4654b14abc7ad6e83a77117bf3acc7", // Jon desk screen 01; remove this digest to revoke.
];
