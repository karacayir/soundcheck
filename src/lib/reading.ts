/** How close to the reading line an item has to come before it takes over. */
const REACH = 70

/**
 * Which item in a scrolling list is being read. An item takes over once its
 * middle is almost at `line`, from either direction, and keeps its place until
 * another one gets there, so nothing changes in the gaps in between.
 */
export function itemAtLine(middles: number[], line: number, current: number): number {
  let nearest = current
  let best = Infinity
  middles.forEach((middle, i) => {
    const distance = Math.abs(middle - line)
    if (distance < best) {
      best = distance
      nearest = i
    }
  })
  if (best <= REACH) return nearest

  // Between two items, whichever came last stays. If the current one is
  // neither of them, the page jumped and it has been left behind.
  const below = middles.findIndex((middle) => middle > line)
  const after = below === -1 ? middles.length : below
  return current === after || current === after - 1 ? current : nearest
}
