const { execFile } = require('child_process');

async function main() {
  const proxy = (process.argv[2] || '').trim();
  if (!proxy) {
    console.error('missing proxy');
    process.exit(1);
  }

  const curlArgs = [
    '--proxy', proxy,
    '--silent',
    '--show-error',
    '--max-time', '15',
    '--header', 'Cache-Control: no-cache',
    '--header', 'Pragma: no-cache',
    `https://ipwho.is/?t=${Date.now()}`
  ];

  execFile('curl.exe', curlArgs, { encoding: 'utf8' }, (error, stdout, stderr) => {
    if (error) {
      const message = (stderr || error.message || 'proxy test failed').trim();
      console.error(message);
      process.exit(1);
      return;
    }

    try {
      const payload = JSON.parse(stdout);
      if (payload.success === false) {
        console.error((payload.message || 'proxy test failed').trim());
        process.exit(1);
        return;
      }

      const ip = payload.ip || '';
      const countryCode = payload.country_code || 'unknown';
      const timezoneId = payload?.timezone?.id || '';
      if (!ip || !timezoneId) {
        console.error('unexpected proxy response');
        process.exit(1);
        return;
      }

      console.log(`${ip}|${countryCode}|${timezoneId}|ipwho.is`);
    } catch (_) {
      console.error('unexpected proxy response');
      process.exit(1);
    }
  });
}

main();
