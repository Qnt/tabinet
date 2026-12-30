declare module '*.woff?outline' {
  const data: readonly [number, string];
  export default data;
}
declare module 'tiny-inflate' {
  export default function inflate(data: Uint8Array, target: Uint8Array): Uint8Array;
}
