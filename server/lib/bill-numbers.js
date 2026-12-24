const formatBillNumber = (value) => `BILL-${String(value).padStart(6, '0')}`;

// PostgreSQL never hands out the same sequence value twice, so a number is not
// repeated after a bill is deleted or when two bills are created at the same moment.
const nextStoredBillNumber = async (prisma) => {
  const [{ value }] = await prisma.$queryRaw`SELECT nextval('bill_number_seq') AS value`;
  return formatBillNumber(value);
};

const createBillNumberCounter = () => {
  let last = 0;
  return () => {
    last += 1;
    return formatBillNumber(last);
  };
};

module.exports = {
  createBillNumberCounter,
  formatBillNumber,
  nextStoredBillNumber,
};
