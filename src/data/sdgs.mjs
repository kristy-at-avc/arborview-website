// UN Sustainable Development Goals. The data files store only goal numbers;
// the site maps them to these names and to the official icons in brand/sdg/.
// Icons: download the official set from
// https://www.un.org/sustainabledevelopment/news/communications-material/
// and save each goal's SVG unaltered as brand/sdg/sdg-01.svg … sdg-17.svg.
export const SDGS = {
  1: 'No Poverty',
  2: 'Zero Hunger',
  3: 'Good Health and Well-being',
  4: 'Quality Education',
  5: 'Gender Equality',
  6: 'Clean Water and Sanitation',
  7: 'Affordable and Clean Energy',
  8: 'Decent Work and Economic Growth',
  9: 'Industry, Innovation and Infrastructure',
  10: 'Reduced Inequalities',
  11: 'Sustainable Cities and Communities',
  12: 'Responsible Consumption and Production',
  13: 'Climate Action',
  14: 'Life Below Water',
  15: 'Life on Land',
  16: 'Peace, Justice and Strong Institutions',
  17: 'Partnerships for the Goals',
};

export const sdgIconFile = (n) => `brand/sdg/sdg-${String(n).padStart(2, '0')}.svg`;
