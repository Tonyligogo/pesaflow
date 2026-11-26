export const MPESA_PATTERNS = {
  reference: /^([A-Z0-9]{10})\s+Confirmed\b/i,

  amount: /\b(?:Ksh|KES)\.?\s*([\d,]+(?:\.\d{1,2})?)/i,

  balance:
    /\b(?:New\s+(?:M-PESA\s+)?|M-PESA\s+)balance\s+is\s+(?:Ksh|KES)\.?\s*([\d,]+(?:\.\d{1,2})?)/i,

  fee: /Transaction\s+cost[,\s:]+(?:Ksh|KES)\.?\s*([\d,]+(?:\.\d{1,2})?)/i,

  dateTime:
    /\bon\s+(\d{1,2}\/\d{1,2}\/(?:\d{4}|\d{2}))\s+(?:at\s+)?(\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM))\b/i,

  receiveMoney:
    /You\s+have\s+received\s+(?:Ksh|KES)\.?\s*[\d,.]+\s+from\s+(.+?)\s+on\s+\d{1,2}\//i,

  sendMoney: /(?:Ksh|KES)\.?\s*[\d,.]+\s+sent\s+to\s+(.+?)\s+on\s+\d{1,2}\//i,

  buyGoods: /(?:Ksh|KES)\.?\s*[\d,.]+\s+paid\s+to\s+(.+?)\s+on\s+\d{1,2}\//i,

  payBill:
    /(?:Ksh|KES)\.?\s*[\d,.]+\s+sent\s+to\s+(.+?)\s+for\s+account\s+(.+?)\s+on\s+\d{1,2}\//i,

  transferFromAccount:
    /(?:Ksh|KES)\.?\s*[\d,.]+\s+transferred\s+from\s+(M-Shwari)\s+account\s+on\s+\d{1,2}\//i,

  transferToAccount:
    /(?:Ksh|KES)\.?\s*[\d,.]+\s+transferred\s+to\s+(M-Shwari)\s+account\s+on\s+\d{1,2}\//i,

  mshwariBalance:
    /(?:New\s+)?M-Shwari(?:\s+savings?\s+account)?\s+balance\s+is\s+(?:Ksh|KES)\.?\s*([\d,]+(?:\.\d{1,2})?)/i,

  trailingPhone: /\s+((?:\+254|254|0)[17][\d*]{8})$/,

  // buyAirtime:
  //   /You\s+bought\s+(?:Ksh|KES)\.?\s*[\d,.]+\s+of\s+airtime\s+on\s+\d{1,2}\//i,

  buyAirtime:
    /\b(?:You\s+)?bought\s+(?:Ksh|KES)\.?\s*([\d,]+(?:\.\d{1,2})?)\s+(?:of\s+)?airtime(?:\s+for\s+(.+?))?(?=\s+on\s+\d{1,2}\/\d{1,2}\/\d{2,4}\b)/i,
};
