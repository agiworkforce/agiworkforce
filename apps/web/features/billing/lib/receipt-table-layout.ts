/**
 * On a phone each row of a receipt table becomes three short lines, so the
 * status and the receipt are read without scrolling sideways. A browser may drop
 * the table roles of rows laid out as a grid, so every element states its own.
 */
export const RECEIPT_TABLE = {
  table: 'max-md:block',
  head: 'max-md:sr-only',
  body: 'max-md:block',
  row: 'max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-4 max-md:gap-y-1 max-md:px-4 max-md:py-3',
  date: 'max-md:col-start-1 max-md:row-start-1 max-md:p-0',
  amount: 'max-md:col-start-2 max-md:row-start-1 max-md:p-0 max-md:text-end',
  detail: 'max-md:col-start-1 max-md:row-start-2 max-md:p-0',
  status: 'max-md:col-start-2 max-md:row-start-2 max-md:p-0 max-md:text-end',
  receipt: 'max-md:col-span-2 max-md:row-start-3 max-md:p-0 max-md:text-start',
} as const;
