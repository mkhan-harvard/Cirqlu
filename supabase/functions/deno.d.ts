// Just enough of the Deno runtime's API for `tsc` to check the function entry points.
// Deno supplies the real definitions when the functions run.
declare namespace Deno {
  export const env: { get(name: string): string | undefined };
  export function serve(handler: (request: Request) => Response | Promise<Response>): unknown;
}
