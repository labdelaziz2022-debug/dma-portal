/** DMA uses its dedicated instruction; other targets retain instructions 2 and 3. */
export function routingInstructions(targetSystemId: number): number[] {
  return targetSystemId === 2 ? [1] : [2, 3];
}
