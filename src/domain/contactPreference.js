// کدام دسته از مخاطبین برای هر کار محتمل‌تر است.
const BY_DEAL = { buy: ['buyer'], sell: ['seller', 'owner'], rent: ['tenant', 'landlord'], presale: ['buyer', 'builder'] };
const BY_TYPE = {
  visit: ['buyer', 'tenant'], followup: ['buyer', 'tenant'], negotiation: ['buyer', 'seller', 'owner'],
  contract_draft: ['buyer', 'seller', 'tenant', 'landlord'], contract_sign: ['buyer', 'seller', 'tenant', 'landlord'], admin: ['colleague'],
};
export const preferredContactTypes = (activityType, deal) => BY_DEAL[deal] ?? BY_TYPE[activityType] ?? [];
