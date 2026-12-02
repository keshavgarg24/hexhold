/** Counters and gauges in the Prometheus text format, which most monitoring tools read. */
export class Metrics {
  private readonly counters = new Map<string, number>();
  private readonly gauges = new Map<string, () => number>();

  count(name: string, by = 1) {
    this.counters.set(name, (this.counters.get(name) ?? 0) + by);
  }

  value(name: string) {
    return this.counters.get(name) ?? 0;
  }

  gauge(name: string, read: () => number) {
    this.gauges.set(name, read);
  }

  render(): string {
    const lines: string[] = [];
    for (const [name, total] of this.counters) {
      lines.push(`# TYPE hexhold_${name} counter`, `hexhold_${name} ${total}`);
    }
    for (const [name, read] of this.gauges) {
      lines.push(`# TYPE hexhold_${name} gauge`, `hexhold_${name} ${read()}`);
    }
    return `${lines.join('\n')}\n`;
  }
}
