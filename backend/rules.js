// All dates are local Pakistan time: YYYY-MM-DDTHH:mm. PKT has no DST.
export const FORMATS = ['Workshop','Competition'];
export const ROLES = ['participant','organizer','admin','judge'];
export const STATES = ['Upcoming','Closed','Open'];
export class AppError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export function assert(condition, message, status = 400) {
  if (!condition) throw new AppError(message, status);
}
export function clean(value) { return typeof value === 'string' ? value.trim() : ''; }
export function integerValue(value) {
  if (typeof value === 'string' && /^[+-]?\d+$/.test(value.trim())) return Number(value.trim());
  return value;
}
export function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s+'T00:00:00Z');
  return !Number.isNaN(+d) && d.toISOString().slice(0,10) === s;
}
export function validTime(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) &&
    validDate(s.slice(0,10)) && Number(s.slice(11,13)) < 24 && Number(s.slice(14,16)) < 60;
}
export function addDays(date, n) {
  const d = new Date(date+'T00:00:00Z'); d.setUTCDate(d.getUTCDate()+n);
  return d.toISOString().slice(0,10);
}
export function state(event, clock) {
  return !event.published ? 'Draft' : clock < event.opensAt ? 'Upcoming' : clock < event.closesAt ? 'Open' : 'Closed';
}
export function counts(events, clock) {
  const result = { Upcoming:0, Open:0, Closed:0, Draft:0 };
  for (const event of events) result[state(event, clock)]++;
  return result;
}
export function cmp(a,b) { return a < b ? -1 : a > b ? 1 : 0; }
export function byClose(a,b) { return cmp(a.closesAt,b.closesAt) || cmp(a.code,b.code); }
export function validateEvent(event, festival) {
  assert(typeof event.code === 'string' && /^[A-Z0-9]+$/.test(event.code), 'Event code must contain only uppercase English letters and digits.');
  assert(clean(event.title) && clean(event.description), 'Title and description are required.');
  assert(FORMATS.includes(event.format), 'Format must be Workshop or Competition.');
  assert(Number.isInteger(event.capacity) && event.capacity >= 1 && event.capacity <= 26, 'Capacity must be a whole number from 1 to 26.');
  assert(Number.isInteger(event.fee) && event.fee >= 0 && event.fee <= 5000, 'Entry fee must be a whole number from PKR 0 to 5,000.');
  assert(validTime(event.opensAt) && validTime(event.closesAt), 'Opening and closing must be valid dates and times with one-minute precision.');
  assert(event.opensAt < event.closesAt, 'Opening must precede closing.');
  assert(event.closesAt < festival.firstDate+'T00:00', 'Closing must be strictly before midnight on the first festival date.');
}
export function validateOverlap(events, candidate) {
  if (!candidate.published || candidate.format !== 'Workshop') return;
  const relevant = events.filter(e => e.id !== candidate.id && e.published && e.format === 'Workshop' && e.ownerId === candidate.ownerId).concat(candidate);
  // Closing (-1) is processed before opening (+1) at the same minute.
  const edges = relevant.flatMap(e => [[e.opensAt,1],[e.closesAt,-1]]).sort((a,b) => cmp(a[0],b[0]) || a[1]-b[1]);
  let open = 0;
  for (const [,delta] of edges) {
    open += delta;
    assert(open <= 2, 'P16 allows at most two overlapping published workshop registration windows per organizer.');
  }
}
export function makeEvent(body, ownerId, id) {
  return { id, ownerId, code:typeof body.code === 'string' ? body.code : '', title:clean(body.title), description:clean(body.description), format:body.format,
    capacity:integerValue(body.capacity), fee:integerValue(body.fee), opensAt:body.opensAt, closesAt:body.closesAt, published:false };
}
export function editEvent(original, body, festival, all) {
  const allowed = ['title','description','format','capacity','fee','opensAt','closesAt'];
  assert(!Object.hasOwn(body,'code') || body.code === original.code, 'Event code is immutable.');
  assert(!Object.hasOwn(body,'ownerId') || body.ownerId === original.ownerId, 'Event owner cannot change.');
  assert(!Object.hasOwn(body,'published') || body.published === original.published, 'Use Publish or Unpublish to change publication.');
  const next = {...original};
  for (const key of allowed) if (Object.hasOwn(body,key)) {
    const value = ['capacity','fee'].includes(key) ? integerValue(body[key]) : body[key];
    if (original.published && festival.clock >= original.opensAt && !['title','description'].includes(key))
      assert(value === original[key], 'After opening, only title and description may be edited.');
    next[key] = ['title','description'].includes(key) ? clean(value) : value;
  }
  validateEvent(next,festival);
  validateOverlap(all,next);
  return next;
}
export function catalog(events, clock, query = {}) {
  const search = clean(query.search).toLowerCase();
  const filtered = events.filter(e => e.published && e.title.toLowerCase().includes(search)
    && (!query.format || e.format === query.format) && (!query.state || state(e,clock) === query.state));
  const sort = query.sort || 'default';
  filtered.sort((a,b) => {
    if (sort === 'fee-asc' || sort === 'fee-desc') return (sort === 'fee-asc' ? a.fee-b.fee : b.fee-a.fee) || cmp(a.code,b.code);
    if (sort === 'close-asc' || sort === 'close-desc') return (sort === 'close-asc' ? cmp(a.closesAt,b.closesAt) : cmp(b.closesAt,a.closesAt)) || cmp(a.code,b.code);
    return STATES.indexOf(state(a,clock))-STATES.indexOf(state(b,clock)) || byClose(a,b);
  });
  const total = filtered.length, pages = Math.max(1,Math.ceil(total/6));
  const page = Math.min(pages,Math.max(1,Number.parseInt(query.page,10)||1));
  return { total, pages, page, events:filtered.slice((page-1)*6,page*6) };
}
