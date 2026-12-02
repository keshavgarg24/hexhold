/** Binary max-heap of (priority, value) pairs. */
export class MaxHeap<T> {
  private readonly items: { priority: number; value: T }[] = [];

  get size() {
    return this.items.length;
  }

  push(priority: number, value: T) {
    const items = this.items;
    let i = items.push({ priority, value }) - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if ((items[parent] as { priority: number }).priority >= priority) break;
      items[i] = items[parent] as (typeof items)[number];
      i = parent;
    }
    items[i] = { priority, value };
  }

  pop(): { priority: number; value: T } | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (!items.length || !last) return top;
    let i = 0;
    for (;;) {
      let child = i * 2 + 1;
      if (child >= items.length) break;
      const right = child + 1;
      if (right < items.length && (items[right]?.priority ?? 0) > (items[child]?.priority ?? 0))
        child = right;
      if ((items[child]?.priority ?? 0) <= last.priority) break;
      items[i] = items[child] as (typeof items)[number];
      i = child;
    }
    items[i] = last;
    return top;
  }
}
