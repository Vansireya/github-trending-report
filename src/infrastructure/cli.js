function parseDateArgument(args = process.argv.slice(2)) {
  const dateIndex = args.indexOf('--date');
  if (dateIndex === -1) return null;
  const date = args[dateIndex + 1];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) {
    throw new Error('--date 必须使用 YYYY-MM-DD 格式');
  }
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error(`无效日期: ${date}`);
  }
  return date;
}

function getTargetDate(args) {
  const requested = parseDateArgument(args);
  if (requested) return requested;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

module.exports = { getTargetDate, parseDateArgument };
