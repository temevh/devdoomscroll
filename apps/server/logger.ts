export default function logRequest(endpoint: string, ip: string) {
  const now = new Date();
  console.log(`REQ: ${endpoint} ${ip} ${now.toISOString()}`);
}
