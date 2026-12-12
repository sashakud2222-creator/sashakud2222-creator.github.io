// Example jobs. Lengths are text in the preset's unit; prices are example figures, not store quotes.
// stocks: [length, quantity available (null = unlimited), price each (null = none)]
export const PRESETS = [
  {
    id: 'workbench', name: '2x4 workbench from 8 ft studs', unit: 'in', kerf: '1/8', keep: '12',
    stocks: [["8'", null, null]],
    parts: [['34 1/2', 4, 'Leg'], ['57', 4, 'Long rail'], ['21', 6, 'Short rail'], ['18', 2, 'Stretcher']],
  },
  {
    id: 'shelving', name: 'Shelving unit from 8, 10 and 12 ft boards (example prices)', unit: 'in', kerf: '1/8', keep: '12',
    stocks: [["8'", null, 12], ["10'", null, 16], ["12'", null, 19]],
    parts: [['72', 2, 'Side'], ['34 1/4', 5, 'Shelf'], ['34 1/4', 2, 'Cleat'], ['70 1/2', 2, 'Back strip']],
  },
  {
    id: 'balusters', name: 'Deck balusters from 8 ft 2x2s', unit: 'in', kerf: '1/8', keep: '12',
    stocks: [["8'", null, null]],
    parts: [['36', 40, 'Baluster']],
  },
  {
    id: 'raised-bed', name: 'Raised garden bed from 3.6 m and 4.8 m timber (cm)', unit: 'cm', kerf: '0.3', keep: '30',
    stocks: [['360', null, null], ['480', null, null]],
    parts: [['180', 6, 'Long side'], ['90', 6, 'Short side'], ['45', 4, 'Corner post']],
  },
  {
    id: 'steel-frame', name: 'Welded steel frame from 6 m tube (mm)', unit: 'mm', kerf: '3', trim: '5', keep: '300',
    stocks: [['6000', null, null]],
    parts: [['1200', 4, 'Top rail'], ['800', 4, 'Side rail'], ['750', 6, 'Leg'], ['450', 8, 'Brace']],
  },
  {
    id: 'handrail', name: 'Pipe handrail from 21 ft sticks (inches)', unit: 'in', kerf: '1/16', keep: '12',
    stocks: [["21'", null, null]],
    parts: [['42', 8, 'Post'], ['94 1/2', 3, 'Top rail'], ['92', 3, 'Mid rail']],
  },
  {
    id: 'extrusion', name: 'Aluminium extrusion frame, bars on hand + 3 m bars (m)', unit: 'm', kerf: '0.003', keep: '0.2',
    stocks: [['2.2', 3, 0], ['3', null, 14]],
    parts: [['1.1', 4, 'Upright'], ['0.6', 8, 'Cross bar'], ['0.42', 4, 'Shelf rail']],
  },
];
