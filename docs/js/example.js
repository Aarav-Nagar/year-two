// The worked example. Both colleges and every figure are invented.
export const EXAMPLE_RATE = 0.03;

export function exampleOffers() {
  return [
    {
      name: 'Quillon University',
      tuition: 42000,
      housing: 13000,
      other: 3000,
      lines: [
        { id: 'q-founders', name: 'Founders Grant', type: 'grant', amount: 31000, renews: true, condition: '' },
        { id: 'q-dean', name: 'Dean’s Scholarship', type: 'grant', amount: 5000, renews: true, condition: '3.0 college GPA' },
        { id: 'q-work', name: 'Work-study', type: 'work', amount: 2500, renews: true, condition: '' },
        { id: 'q-loan', name: 'Federal loan', type: 'federal', amount: 5500, renews: true, condition: '' },
      ],
    },
    {
      name: 'Brackenford State',
      tuition: 12000,
      housing: 12500,
      other: 3500,
      lines: [
        { id: 'b-access', name: 'Access Grant', type: 'grant', amount: 1500, renews: true, condition: 'a new aid form each year' },
        { id: 'b-welcome', name: 'Welcome Award', type: 'grant', amount: 7000, renews: false, condition: '' },
        { id: 'b-work', name: 'Work-study', type: 'work', amount: 2000, renews: true, condition: '' },
        { id: 'b-loan', name: 'Federal loan', type: 'federal', amount: 5500, renews: true, condition: '' },
      ],
    },
  ];
}
