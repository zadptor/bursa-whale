export const calculateFees = (quantity: string, price: string) => {
  const qty = parseFloat(quantity) * 100;
  const prc = parseFloat(price);
  if (isNaN(qty) || isNaN(prc)) return { commission: 0, platform: 0, total: 0, value: 0 };
  
  const value = qty * prc;
  const commission = Math.max(3, value * 0.0003);
  const platform = Math.max(3, value * 0.0003);
  return {
    commission,
    platform,
    total: commission + platform,
    value
  };
};
