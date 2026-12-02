// Small builders for the guide's content. Text given to them is written by us, not by players.
export interface Topic {
  id: string;
  title: string;
  /** Extra words people might search for that the text itself does not use. */
  also?: string;
  body: string;
}
export interface Chapter {
  id: string;
  title: string;
  summary: string;
  topics: Topic[];
}

export const esc = (value: string | number) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export const p = (...text: string[]) => text.map((t) => `<p>${t}</p>`).join('');
export const ul = (items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
export const steps = (items: string[]) => `<ol>${items.map((i) => `<li>${i}</li>`).join('')}</ol>`;
export const table = (head: string[], rows: (string | number)[][]) =>
  `<div class="table"><table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></div>`;
export const example = (title: string, body: string) =>
  `<aside class="example"><strong>Example: ${title}</strong>${body}</aside>`;
export const note = (body: string) => `<aside class="note">${body}</aside>`;
export const swatch = (color: string) => `<i class="swatch" style="background:${color}"></i>`;
export const kbd = (key: string) => `<kbd>${key}</kbd>`;
