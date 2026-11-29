// Checks that the page looks and behaves the way it should.
// The weather and place-search services are replaced with sample answers,
// so the checks don't depend on today's real weather or an internet connection.
const { test, expect } = require('@playwright/test');

const LONDON = { latitude: 51.5, longitude: -0.12 };

const CENTRAL_LONDON = { latitude: '51.5074', longitude: '-0.1278' };

// A sample hourly forecast, like Open-Meteo's, covering every day the checks might pick.
// Every hour is cool, dry and cloudy (10°C, feels like 8°C), light from 07:00 to 17:00,
// unless change(time) returns different values for that hour, e.g. { precipitation_probability: 60 }.
function hourlyForecast(change = () => ({})) {
  const hourly = {
    time: [], temperature_2m: [], apparent_temperature: [], wind_speed_10m: [], wind_gusts_10m: [],
    precipitation_probability: [], cloud_cover: [], is_day: [], relative_humidity_2m: [],
  };
  const first = Date.UTC(2026, 9, 25);
  const last = Date.now() + 10 * 24 * 60 * 60 * 1000;
  for (let t = first; t < last; t += 60 * 60 * 1000) {
    const time = new Date(t).toISOString().slice(0, 16);
    const hour = new Date(t).getUTCHours();
    const values = {
      temperature_2m: 10.2,
      apparent_temperature: 8.1,
      wind_speed_10m: 12,
      wind_gusts_10m: 25,
      precipitation_probability: 10,
      cloud_cover: 80,
      is_day: hour >= 7 && hour <= 17 ? 1 : 0,
      relative_humidity_2m: 82,
      ...change(time),
    };
    hourly.time.push(time);
    for (const [field, value] of Object.entries(values)) hourly[field].push(value);
  }
  return { hourly };
}

const sampleWeather = hourlyForecast();

const samplePlaces = {
  results: [
    { name: 'Málaga', admin1: 'Andalusia', country: 'Spain', latitude: 36.72, longitude: -4.42 },
    { name: 'Malaga', admin1: 'Western Australia', country: 'Australia', latitude: -31.85, longitude: 115.89 },
  ],
};

async function mockServices(page, { weather = sampleWeather, places = samplePlaces } = {}) {
  const requests = [];
  await page.route('https://api.open-meteo.com/**', (route) => {
    requests.push(new URL(route.request().url()));
    return weather ? route.fulfill({ json: weather }) : route.fulfill({ status: 500, body: '' });
  });
  await page.route('https://geocoding-api.open-meteo.com/**', (route) => route.fulfill({ json: places }));
  return requests;
}

// Pretends Getting to know you was filled in earlier, so the page opens on Plan a session.
// Only fills it in when nothing is saved yet, so later saves survive a reload.
async function withProfile(page, profile = { name: 'Bradley', warmth: 'neutral' }) {
  await page.addInitScript((saved) => {
    if (!localStorage.getItem('what-to-wear')) {
      localStorage.setItem('what-to-wear', JSON.stringify({ profile: saved }));
    }
  }, profile);
}

// Checks the three outfit cards: Upper body, Lower body, Accessories
async function expectOutfit(page, [upper, lower, accessories]) {
  await expect(page.locator('#kit-upper')).toHaveText(upper);
  await expect(page.locator('#kit-lower')).toHaveText(lower);
  await expect(page.locator('#kit-accessories')).toHaveText(accessories);
}

// Fills in the session: today, 07:00, 8 km, Easy (unless told otherwise)
async function fillSession(page, { day, time = '07:00', distance = '8', duration, effort = 'Easy' } = {}) {
  if (day) await page.getByRole('radio', { name: day }).check({ force: true });
  else await page.locator('#days label').first().click();
  await page.getByLabel('Start time').fill(time);
  await page.getByRole('spinbutton', { name: 'Distance' }).fill(distance);
  if (duration) await page.getByRole('spinbutton', { name: 'Duration' }).fill(duration);
  await page.locator('.efforts').getByText(effort, { exact: true }).click();
}

// Fills in the session, then taps "What should I wear?" to go from Plan a session to Your outfit
async function openOutfit(page, session) {
  await fillSession(page, session);
  await page.getByRole('button', { name: 'What should I wear?' }).click();
  await expect(page.locator('#outfit-screen')).toBeVisible();
}

test.describe('with location allowed', () => {
  test.use({ geolocation: LONDON, permissions: ['geolocation'], timezoneId: 'Europe/London' });
  test.beforeEach(async ({ page }, testInfo) => {
    if (!testInfo.title.startsWith('first launch')) await withProfile(page);
  });

  test('page has the right title in the browser tab', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await expect(page).toHaveTitle('What to wear');
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('What to wear');
  });

  test('uses your current location and shows the six readings', async ({ page }) => {
    const requests = await mockServices(page);
    await page.goto('/');
    await expect(page.locator('#location-name')).toHaveText('Your current location');
    // The forecast is fetched once the session is planned, not before
    expect(requests).toHaveLength(0);
    await openOutfit(page);
    await expect(page.locator('.readings > div')).toHaveText([
      'Temp10°C', 'Wind km/h12 · gust 25', 'Rain10%', 'SkyCloudy', 'Humidity82%', 'LightDaylight',
    ]);
    await expect(page.locator('#place-note')).toHaveText('Forecast for where you are now.');
    expect(requests).toHaveLength(1);
    expect(requests[0].searchParams.get('latitude')).toBe('51.5');
    expect(requests[0].searchParams.get('longitude')).toBe('-0.12');
  });

  test('asks Open-Meteo for the hourly forecast with all eight measures, in km/h', async ({ page }) => {
    const requests = await mockServices(page);
    await page.goto('/');
    await openOutfit(page);
    await expect.poll(() => requests.length).toBe(1);
    const params = requests[0].searchParams;
    expect(params.get('hourly').split(',').sort()).toEqual([
      'apparent_temperature', 'cloud_cover', 'is_day', 'precipitation_probability',
      'relative_humidity_2m', 'sunshine_duration', 'temperature_2m', 'uv_index', 'wind_gusts_10m', 'wind_speed_10m',
    ]);
    expect(params.get('daily')).toBe('sunrise,sunset');
    expect(params.get('current')).toBeNull();
    expect(params.get('wind_speed_unit')).toBe('kmh');
    expect(params.get('timezone')).toBe('auto');
    expect(params.get('forecast_days')).toBe('7');
  });

  test('reads the forecast for the chosen day and the hour nearest the start time', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-10-28T07:00:00Z'));
    // Only Friday at 18:00 is warm, sunny-but-dark and windy; everything else is the usual cool and cloudy
    await mockServices(page, {
      weather: hourlyForecast((time) => (time === '2026-10-30T18:00' ? {
        temperature_2m: 14.6, wind_speed_10m: 20.4, wind_gusts_10m: 41, precipitation_probability: 35,
        cloud_cover: 20, is_day: 0, relative_humidity_2m: 64,
      } : {})),
    });
    await page.goto('/');
    await openOutfit(page, { day: 'Friday 30 October', time: '17:45' });
    await expect(page.locator('.readings > div')).toHaveText([
      'Temp15°C', 'Wind km/h20 · gust 41', 'Rain35%', 'SkyClear', 'Humidity64%', 'LightDark',
    ]);

    // 17:29 is nearer 17:00, which is the usual weather
    await page.goBack();
    await page.getByLabel('Start time').fill('17:29');
    await page.getByRole('button', { name: 'What should I wear?' }).click();
    await expect(page.locator('#reading-temperature')).toHaveText('10°C');
    await expect(page.locator('#reading-light')).toHaveText('Daylight');
  });

  test('shows sunny skies when cloud cover is 30% or less in daylight', async ({ page }) => {
    await mockServices(page, { weather: hourlyForecast(() => ({ cloud_cover: 30 })) });
    await page.goto('/');
    await openOutfit(page);
    await expect(page.locator('#reading-sky')).toHaveText('Sunny');
  });

  test('rain during a ride uses the worst hour, from start to finish', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-10-28T06:00:00Z'));
    // Rain is likely at 08:00 only
    await mockServices(page, {
      weather: hourlyForecast((time) => (time === '2026-10-28T08:00' ? { precipitation_probability: 60 } : {})),
    });
    await page.goto('/');
    await page.locator('#plan-screen').getByText('Cycling').click();
    // 07:00 for 48 minutes ends nearest 08:00, so the rain counts
    await openOutfit(page, { duration: '48' });
    await expect(page.locator('#reading-rain')).toHaveText('10%');
    await expect(page.locator('#kit-upper')).toHaveText('Long sleeve + Gilet + Waterproof jacket');

    // 07:00 for 20 minutes is over well before 08:00
    await page.goBack();
    await page.getByRole('spinbutton', { name: 'Duration' }).fill('20');
    await page.getByRole('button', { name: 'What should I wear?' }).click();
    await expect(page.locator('#kit-upper')).toHaveText('Long sleeve + Gilet');
  });

  test('rain doesn\'t change the kit for a run', async ({ page }) => {
    await mockServices(page, { weather: hourlyForecast(() => ({ precipitation_probability: 90 })) });
    await page.goto('/');
    await openOutfit(page);
    await expectOutfit(page, ['Long sleeve', 'Shorts', 'None needed']);
  });

  test('gusts during the run add a gilet', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-10-28T06:00:00Z'));
    // Gusty at 08:00 only; the 8 km run (48 minutes) ends nearest 08:00
    await mockServices(page, {
      weather: hourlyForecast((time) => (time === '2026-10-28T08:00' ? { wind_gusts_10m: 40 } : {})),
    });
    await page.goto('/');
    await openOutfit(page);
    await expectOutfit(page, ['Long sleeve + Gilet', 'Shorts', 'None needed']);
  });

  test('sunny, warm daytime: sun cream and sunglasses', async ({ page }) => {
    await mockServices(page, {
      weather: hourlyForecast(() => ({ temperature_2m: 20, apparent_temperature: 20, cloud_cover: 10 })),
    });
    await page.goto('/');
    await openOutfit(page, { time: '12:00' });
    await expect(page.locator('#kit-accessories')).toHaveText('Sun cream + Sunglasses');
  });

  test('C5: a 07:15 run before a 07:17 sunrise, then bright sun: lights and sunglasses', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-10-28T06:00:00Z'));
    const weather = hourlyForecast(() => ({ cloud_cover: 0 }));
    weather.daily = { time: ['2026-10-28'], sunrise: ['2026-10-28T07:17'], sunset: ['2026-10-28T16:40'] };
    await mockServices(page, { weather });
    await page.goto('/');
    await openOutfit(page, { time: '07:15', distance: '2', duration: '60' });
    await expect(page.locator('#reading-light')).toHaveText('Dark');
    await expect(page.locator('#kit-accessories')).toHaveText('Headband + Sunglasses');
    await expect(page.locator('#notes li')).toHaveText(['Dark at 07:15, light from 07:17: take lights.']);
  });

  test('C6: thin high cloud but real sunshine (Dubai, 22 Nov): sunglasses; sun cream once UV reaches 3', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-10-28T03:00:00Z'));
    // Open-Meteo calls the sky 60% cloudy all morning, but the sun shines the whole time from 07:00.
    // UV is 1 at 07:00, 2 at 08:00, 3 from 09:00.
    const weather = hourlyForecast(() => ({ temperature_2m: 23, apparent_temperature: 25, cloud_cover: 60 }));
    const hour = (t) => Number(t.slice(11, 13));
    weather.hourly.sunshine_duration = weather.hourly.time.map((t) => (hour(t) >= 8 && hour(t) <= 17 ? 3600 : 0));
    weather.hourly.uv_index = weather.hourly.time.map((t) => (hour(t) >= 9 && hour(t) <= 15 ? 3 : Math.max(0, hour(t) - 6)));
    weather.daily = { time: ['2026-10-28'], sunrise: ['2026-10-28T06:30'], sunset: ['2026-10-28T17:30'] };
    await mockServices(page, { weather });
    await page.goto('/');
    // 07:20 to 08:20: sunny, UV at most 2
    await openOutfit(page, { time: '07:20', distance: '2', duration: '60' });
    // Since C7 the Sky reading goes by sunshine too, so it agrees with the sunglasses
    await expect(page.locator('#reading-sky')).toHaveText('Sunny');
    await expect(page.locator('#kit-accessories')).toHaveText('Sunglasses');
    // 08:20 to 09:20 reaches UV 3
    await page.goBack();
    await page.getByLabel('Start time').fill('08:20');
    await page.getByRole('button', { name: 'What should I wear?' }).click();
    await expect(page.locator('#kit-accessories')).toHaveText('Sun cream + Sunglasses');
  });

  test('distance making the outfit lighter adds the warm-up note', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    // Easy 8 km run: 10 °C gives no headband, but feels like 8 °C alone would
    await openOutfit(page);
    await expect(page.locator('#notes li')).toHaveText([
      'You\'ll start a little chilly, but you\'ll warm up as you go.',
    ]);
  });

  test('no notes when nothing applies', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    // Easy 2 km run in daylight: no distance or effort added, dry, calm, steady
    await openOutfit(page, { distance: '2' });
    await expect(page.locator('#kit-upper')).toHaveText('Long sleeve');
    await expect(page.locator('#notes')).toBeHidden();
  });

  test('rain and gusts at the start, and dark: take lights', async ({ page }) => {
    await mockServices(page, {
      weather: hourlyForecast(() => ({ precipitation_probability: 50, wind_gusts_10m: 40 })),
    });
    await page.goto('/');
    await openOutfit(page, { time: '06:00', distance: '2' });
    await expect(page.locator('#notes li')).toHaveText([
      'Rain likely.', 'Gusty.', 'Dark at 06:00: take lights.',
    ]);
  });

  test('notes about the weather changing during the session', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-10-28T06:00:00Z'));
    // A 2-hour run from 16:00: rain and gusts from 17:00, dark and 4° colder by 18:00
    await mockServices(page, {
      weather: hourlyForecast((time) => {
        if (time === '2026-10-28T17:00') return { precipitation_probability: 60, wind_gusts_10m: 45 };
        if (time === '2026-10-28T18:00') return { apparent_temperature: 4.1 };
        return {};
      }),
    });
    await page.goto('/');
    await openOutfit(page, { time: '16:00', distance: '2', duration: '120' });
    await expect(page.locator('#notes li')).toHaveText([
      'Rain likely from 17:00.',
      'Gusty from 17:00.',
      'Dark from 18:00: take lights.',
      'About 4° colder by the end.',
    ]);
    // The readings still show the start
    await expect(page.locator('#reading-rain')).toHaveText('10%');
  });

  test('says so plainly when the forecast doesn\'t cover the chosen time', async ({ page }) => {
    await mockServices(page, { weather: { hourly: { time: [] } } });
    await page.goto('/');
    await openOutfit(page);
    await expect(page.locator('#weather-status')).toHaveText(
      'There\'s no forecast for that day and time yet. Try again later.'
    );
    await expect(page.locator('#results')).toBeHidden();
  });

  test('shows the dressing temperature and how it was worked out', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    // Easy 8 km run, feels like 8.1 °C, neutral: 8.1 + 0 + 2 + 0 + 0 = 10.1, shown as 10
    await openOutfit(page);
    await expect(page.locator('#dressing-temp')).toHaveText('10°C');
    await expect(page.getByText('Dressing for')).toBeVisible();
    await expect(page.locator('#dressing-parts li')).toHaveText([
      'Feels like 8°',
      '+2° for 8 km',
      'Easy +0° · Neutral +0°',
      'From your previous feedback: no change yet',
    ]);
  });

  test('cycling takes off 4 °C, and effort and distance add on', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await page.locator('#plan-screen').getByText('Cycling').click();
    // Hard 25 km ride: 8.1 + 4 + 2 + 0 + 0 − 4 = 10.1, shown as 10
    await openOutfit(page, { distance: '25', effort: 'Hard' });
    await expect(page.locator('#dressing-temp')).toHaveText('10°C');
    await expect(page.locator('#dressing-parts li')).toHaveText([
      'Feels like 8°',
      '+2° for 25 km',
      'Hard +4° · Neutral +0°',
      'From your previous feedback: no change yet · Bike chill −4°',
    ]);
  });

  test('below freezing shows a minus sign', async ({ page }) => {
    await mockServices(page, { weather: hourlyForecast(() => ({ apparent_temperature: -3.4 })) });
    await page.goto('/');
    // Easy 2 km run: −3.4 + 0 + 0 = −3.4, shown as −3
    await openOutfit(page, { distance: '2' });
    await expect(page.locator('#dressing-temp')).toHaveText('−3°C');
    await expect(page.locator('#dressing-parts li').first()).toHaveText('Feels like −3°');
  });

  test('shows running kit by default', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page);
    await expect(page.getByRole('heading', { name: 'Your outfit' })).toBeVisible();
    await expect(page.locator('#summary')).toContainText('run');
    // Easy 8 km run, dressing for 10 °C
    await expectOutfit(page, ['Long sleeve', 'Shorts', 'None needed']);
    await expect(page.locator('#kit li')).toHaveCount(3);
  });

  test('switching to cycling changes the kit', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await page.locator('#plan-screen').getByText('Cycling').click();
    await openOutfit(page);
    await expect(page.locator('#summary')).toContainText('ride');
    // Easy 8 km ride, dressing for 5 °C after the bike chill
    await expectOutfit(page, ['Long sleeve + Gilet', 'Tights', 'Buff + Gloves']);
  });

  test('remembers your choices next time', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await page.locator('#plan-screen').getByText('Cycling').click();
    await page.reload();
    await expect(page.getByRole('radio', { name: 'Cycling' })).toBeChecked();
    await expect(page.getByText('Hello Bradley!')).toBeVisible();
  });

  test('first launch: opens on Getting to know you', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Getting to know you' })).toBeVisible();
    await expect(page.getByText('Three quick questions so every recommendation fits you.')).toBeVisible();
    await expect(page.getByRole('img', { name: 'What to wear' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Your name' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Neutral' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Runs hot' })).not.toBeChecked();
    await expect(page.getByRole('radio', { name: 'Runs cold' })).not.toBeChecked();
    await expect(page.getByText('Runs hot dresses you 2 °C lighter; runs cold, 2 °C warmer.')).toBeVisible();
    await expect(page.locator('.units')).toHaveText(/Temperature\s*°C\s*Wind\s*km\/h\s*Distance\s*km/);
    await expect(page.locator('#plan-screen')).toBeHidden();
    await expect(page.locator('#outfit-screen')).toBeHidden();
  });

  test('first launch: "Let\'s go" needs a name', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await page.getByRole('textbox', { name: 'Your name' }).fill('   ');
    await page.getByRole('button', { name: 'Let\'s go' }).click();
    await expect(page.getByText('Please tell us your name.')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Your name' })).toBeFocused();
    await expect(page.locator('#plan-screen')).toBeHidden();
  });

  test('first launch: "Let\'s go" says hello, and the profile survives closing the app', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await page.getByRole('textbox', { name: 'Your name' }).fill(' Bradley ');
    await page.locator('#profile-screen').getByText('Runs cold', { exact: true }).click();
    await page.getByRole('button', { name: 'Let\'s go' }).click();
    await expect(page.getByRole('heading', { name: 'Plan a session' })).toBeVisible();
    await expect(page.locator('#greeting')).toHaveText('Hello Bradley!');
    await expect(page.locator('#profile-screen')).toBeHidden();

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Plan a session' })).toBeVisible();
    await expect(page.locator('#greeting')).toHaveText('Hello Bradley!');
    await expect(page.locator('#profile-screen')).toBeHidden();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('what-to-wear')).profile);
    expect(saved).toEqual({ name: 'Bradley', warmth: 'cold' });
  });

  test('first launch: asks your usual pace, starting at 6:00 /km and 25 km/h', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const profile = page.locator('#profile-screen');
    await expect(profile.getByRole('heading', { name: 'Your usual pace' })).toBeVisible();
    await expect(profile.getByRole('status', { name: 'Running pace' })).toHaveText('6:00 /km');
    await expect(profile.getByRole('status', { name: 'Cycling speed' })).toHaveText('25 km/h');
    for (const button of await profile.locator('.pace-stepper button').all()) {
      const box = await button.boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('first launch: the pace you choose is saved and used for the duration', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const profile = page.locator('#profile-screen');
    await page.getByLabel('Your name').fill('Bradley');
    // 6:00 → 5:50, and 25 → 27 km/h
    await profile.getByRole('button', { name: 'Running pace 5 seconds faster' }).click();
    await profile.getByRole('button', { name: 'Running pace 5 seconds faster' }).click();
    await expect(profile.getByRole('status', { name: 'Running pace' })).toHaveText('5:50 /km');
    await profile.getByRole('button', { name: 'Cycling speed 1 km/h faster' }).click();
    await profile.getByRole('button', { name: 'Cycling speed 1 km/h faster' }).click();
    await expect(profile.getByRole('status', { name: 'Cycling speed' })).toHaveText('27 km/h');
    await page.getByRole('button', { name: "Let's go" }).click();

    // 5 km at 5:50/km is 29.2 minutes
    const duration = page.getByRole('spinbutton', { name: 'Duration' });
    await expect(duration).toHaveValue('29');
    await expect(page.locator('#duration-hint')).toHaveText('Estimated from your usual pace of 5:50/km. Change it if you like.');
    // 20 km at 27 km/h is 44.4 minutes
    await page.locator('#plan-screen').getByText('Cycling').click();
    await expect(duration).toHaveValue('44');
    await expect(page.locator('#duration-hint')).toHaveText('Estimated from your usual speed of 27 km/h. Change it if you like.');

    await page.reload();
    expect((await page.evaluate(() => JSON.parse(localStorage.getItem('what-to-wear')))).pace)
      .toEqual({ running: 350, cycling: 27 });
    await expect(duration).toHaveValue('44');
  });

  test('first launch: the name box and buttons are big enough to tap', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    for (const target of [
      page.getByRole('textbox', { name: 'Your name' }),
      page.getByRole('button', { name: 'Let\'s go' }),
      page.locator('input[name="warmth"][value="hot"] + span'),
    ]) {
      const box = await target.boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(page.viewportSize().width);
  });

  test('first launch: the name box doesn\'t autocorrect your name', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const name = page.getByRole('textbox', { name: 'Your name' });
    await expect(name).toHaveAttribute('autocorrect', 'off');
    await expect(name).toHaveAttribute('spellcheck', 'false');
  });

  test('first launch: a choice saved by the old version is ticked for you', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('what-to-wear', JSON.stringify({ activity: 'running', preference: 'warm' }));
    });
    await mockServices(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Getting to know you' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Runs hot' })).toBeChecked();
  });

  test('place search buttons and boxes are big enough to tap', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Change', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Town or city' }).fill('Malaga');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByRole('button', { name: 'Málaga, Andalusia, Spain' })).toBeVisible();
    for (const target of [
      page.getByRole('button', { name: 'Change', exact: true }),
      page.getByRole('searchbox', { name: 'Town or city' }),
      page.getByRole('button', { name: 'Search' }),
      page.getByRole('button', { name: 'Málaga, Andalusia, Spain' }),
      page.getByRole('button', { name: 'Use my current location' }),
    ]) {
      const box = await target.boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
  });

  test('can change to another place, and go back to your location', async ({ page }) => {
    const requests = await mockServices(page);
    await page.goto('/');

    await page.getByRole('button', { name: 'Change', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Town or city' }).fill('Malaga');
    await page.getByRole('button', { name: 'Search' }).click();
    await page.getByRole('button', { name: 'Málaga, Andalusia, Spain' }).click();

    await expect(page.locator('#location-name')).toHaveText('Málaga, Andalusia, Spain');
    await openOutfit(page);
    await expect(page.locator('#place-note')).toHaveText('Forecast for Málaga, Andalusia, Spain.');
    expect(requests.at(-1).searchParams.get('latitude')).toBe('36.72');

    // The holiday location is remembered after closing the page
    await page.reload();
    await expect(page.locator('#location-name')).toHaveText('Málaga, Andalusia, Spain');

    await page.getByRole('button', { name: 'Change', exact: true }).click();
    await page.getByRole('button', { name: 'Use my current location' }).click();
    await expect(page.locator('#location-name')).toHaveText('Your current location');
    await openOutfit(page);
    await expect(page.locator('#place-note')).toHaveText('Forecast for where you are now.');
    expect(requests.at(-1).searchParams.get('latitude')).toBe('51.5');
  });

  test('tells you when a place can\'t be found', async ({ page }) => {
    await mockServices(page, { places: {} });
    await page.goto('/');
    await page.getByRole('button', { name: 'Change', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Town or city' }).fill('Nowhereville');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.locator('#status')).toHaveText(
      'No places found for "Nowhereville". Check the spelling and try again.'
    );
  });

  test('tells you when the weather can\'t be fetched', async ({ page }) => {
    await mockServices(page, { weather: null });
    await page.goto('/');
    await openOutfit(page);
    await expect(page.locator('#weather-status')).toHaveText(
      'Couldn\'t get the forecast right now. Check your connection and try again.'
    );
    await expect(page.locator('#results')).toBeHidden();
  });

  test('shows the logo and tagline', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const logo = page.getByRole('img', { name: 'What to wear' });
    await expect(logo).toBeVisible();
    // The picture really loaded, not just an empty box
    await expect.poll(() => logo.evaluate((img) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
    await expect(page.getByText('Whatever the weather, get it right')).toBeVisible();
  });

  test('colours match the design', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(14, 14, 18)'); // #0E0E12
    await expect(page.locator('body')).toHaveCSS('color', 'rgb(244, 244, 246)'); // text #F4F4F6
    await expect(page.locator('.tagline')).toHaveCSS('color', 'rgb(166, 166, 176)'); // secondary #A6A6B0
    const change = page.getByRole('button', { name: 'Change', exact: true });
    await expect(change).toHaveCSS('color', 'rgb(196, 167, 255)'); // accent text #C4A7FF
    await expect(page.locator('input[name="activity"][value="running"] + span')).toHaveCSS('background-color', 'rgb(124, 58, 237)'); // selected #7C3AED
    await change.click();
    const box = page.getByRole('searchbox', { name: 'Town or city' });
    await expect(box).toHaveCSS('background-color', 'rgb(24, 24, 29)'); // inputs #18181D
    await expect(box).toHaveCSS('border-top-color', 'rgb(38, 38, 45)'); // borders #26262D
  });

  test('uses Calibri first, with Carlito as the fallback', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const fonts = await page.locator('body').evaluate((el) => getComputedStyle(el).fontFamily);
    expect(fonts.replace(/"/g, '')).toBe('Calibri, Carlito, sans-serif');
  });

  test('Carlito font is loaded', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const loaded = await page.evaluate(() => document.fonts.check('700 16px Carlito'));
    expect(loaded).toBe(true);
  });

  test('has its own home-screen icon, 180 by 180', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const href = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
    const size = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, href);
    expect(size).toEqual([180, 180]);
  });

  test('page does not scroll sideways', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    let scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(page.viewportSize().width);
    await openOutfit(page);
    await expect(page.locator('#kit-upper')).not.toBeEmpty();
    // A long wind reading still fits
    await expect(page.locator('#reading-wind')).toBeVisible();
    scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(page.viewportSize().width);
  });

  test('day picker: today and the next 5 days, nothing later', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-10-28T07:00:00Z'));
    await mockServices(page);
    await page.goto('/');
    await expect(page.getByText('Day · up to 5 days ahead')).toBeVisible();
    await expect(page.locator('#days label')).toHaveText(['Wed28', 'Thu29', 'Fri30', 'Sat31', 'Sun1', 'Mon2']);
    await expect(page.getByRole('radio', { name: 'Today, Wednesday 28 October' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Monday 2 November' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Tuesday 3 November' })).toHaveCount(0);
    // No day is chosen until you pick one
    await expect(page.locator('input[name="day"]:checked')).toHaveCount(0);
  });

  test('the day picker moves on when the app is reopened the next day', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-10-28T23:00:00Z') });
    await mockServices(page);
    await page.goto('/');
    await page.getByRole('radio', { name: 'Friday 30 October' }).check({ force: true });
    await page.clock.fastForward('02:00:00');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.locator('#days label').first()).toHaveText('Thu29');
    await expect(page.locator('#days label')).toHaveCount(6);
    // Your choice is kept
    await expect(page.getByRole('radio', { name: 'Friday 30 October' })).toBeChecked();
  });

  test('"What should I wear?" only works once every input is filled in', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    // The distance starts filled in, so empty it to check it's needed too
    await page.getByRole('spinbutton', { name: 'Distance' }).fill('');
    await page.getByRole('spinbutton', { name: 'Duration' }).fill('');
    const wear = page.getByRole('button', { name: 'What should I wear?' });
    await wear.click();
    await expect(page.locator('#plan-screen')).toBeVisible();
    await expect(page.locator('#outfit-screen')).toBeHidden();
    await expect(page.locator('#session-error')).toHaveText(
      'Please add the day, start time, distance, duration and effort first.'
    );
    await expect(page.getByText('Choose a day.')).toBeVisible();
    await expect(page.getByText('Choose a start time.')).toBeVisible();
    await expect(page.getByText('Enter a distance in km.')).toBeVisible();
    await expect(page.getByText('Enter how long it will take, in minutes.')).toBeVisible();
    await expect(page.getByText('Choose an effort.')).toBeVisible();

    // Each message goes as soon as that input is filled in
    await page.locator('#days label').nth(1).click();
    await expect(page.getByText('Choose a day.')).toBeHidden();
    await page.getByLabel('Start time').fill('06:30');
    await expect(page.getByText('Choose a start time.')).toBeHidden();
    await page.getByRole('spinbutton', { name: 'Distance' }).fill('10');
    await expect(page.getByText('Enter a distance in km.')).toBeHidden();
    await expect(page.getByText('Enter how long it will take, in minutes.')).toBeHidden();

    // Still missing the effort
    await wear.click();
    await expect(page.locator('#session-error')).toHaveText('Please add the effort first.');
    await expect(page.locator('#outfit-screen')).toBeHidden();

    await page.locator('.efforts').getByText('Hard', { exact: true }).click();
    await expect(page.locator('#session-error')).toBeHidden();
    await wear.click();
    await expect(page.locator('#outfit-screen')).toBeVisible();
    await expect(page.locator('#summary')).toContainText('06:30 · Hard 10 km run');
  });

  test('a missing input is pointed out first', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await fillSession(page);
    await page.getByLabel('Start time').fill('');
    await page.getByRole('button', { name: 'What should I wear?' }).click();
    await expect(page.locator('#session-error')).toHaveText('Please add the start time first.');
    await expect(page.getByLabel('Start time')).toBeFocused();
    await expect(page.getByLabel('Start time')).toHaveAttribute('aria-invalid', 'true');
  });

  test('distance and duration must make sense', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await fillSession(page, { distance: '0' });
    await page.getByRole('button', { name: 'What should I wear?' }).click();
    await expect(page.locator('#session-error')).toHaveText('Please add the distance and duration first.');
    await page.getByRole('spinbutton', { name: 'Distance' }).fill('5');
    await page.getByRole('spinbutton', { name: 'Duration' }).fill('0');
    await page.getByRole('button', { name: 'What should I wear?' }).click();
    await expect(page.locator('#session-error')).toHaveText('Please add the duration first.');
    await expect(page.locator('#outfit-screen')).toBeHidden();
  });

  test('duration is worked out from the distance: running about 6 min/km', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const duration = page.getByRole('spinbutton', { name: 'Duration' });
    // Starts at 5 km, so 30 minutes
    await expect(duration).toHaveValue('30');
    await page.getByRole('spinbutton', { name: 'Distance' }).fill('8');
    await expect(duration).toHaveValue('48');
    await page.getByRole('spinbutton', { name: 'Distance' }).fill('5.5');
    await expect(duration).toHaveValue('33');
    await expect(page.locator('#duration-hint')).toHaveText('Estimated from your usual pace of 6:00/km. Change it if you like.');
  });

  test('duration is worked out from the distance: cycling about 25 km/h', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await page.locator('#plan-screen').getByText('Cycling').click();
    const duration = page.getByRole('spinbutton', { name: 'Duration' });
    // Starts at 20 km, so 48 minutes
    await expect(duration).toHaveValue('48');
    await page.getByRole('spinbutton', { name: 'Distance' }).fill('25');
    await expect(duration).toHaveValue('60');
    await page.getByRole('spinbutton', { name: 'Distance' }).fill('30');
    await expect(duration).toHaveValue('72');
    await expect(page.locator('#duration-hint')).toHaveText('Estimated from your usual speed of 25 km/h. Change it if you like.');
    // Switching to running works it out again, from running's own 5 km
    await page.locator('#plan-screen').getByText('Running').click();
    await expect(duration).toHaveValue('30');
  });

  test('duration rounds to the nearest minute, and is never less than 1', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const distance = page.getByRole('spinbutton', { name: 'Distance' });
    const duration = page.getByRole('spinbutton', { name: 'Duration' });
    // 6 min/km: 4.25 km is 25.5 minutes, which rounds up to 26; 4.24 km is 25.44, which rounds down to 25
    await distance.fill('4.25');
    await expect(duration).toHaveValue('26');
    await distance.fill('4.24');
    await expect(duration).toHaveValue('25');
    await distance.fill('0.05');
    await expect(duration).toHaveValue('1');
  });

  test('a duration you type yourself is kept', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const distance = page.getByRole('spinbutton', { name: 'Distance' });
    const duration = page.getByRole('spinbutton', { name: 'Duration' });
    await distance.fill('8');
    await duration.fill('55');
    await distance.fill('10');
    await page.locator('#plan-screen').getByText('Cycling').click();
    await expect(duration).toHaveValue('55');
    await fillSession(page, { distance: '10' });
    await page.getByRole('button', { name: 'What should I wear?' }).click();
    await expect(page.locator('#outfit-screen')).toBeVisible();
    // Emptying it hands it back to the distance
    await page.goBack();
    await duration.fill('');
    await distance.fill('12');
    await expect(duration).toHaveValue('29');
  });

  test('a duration you type yourself says so, and is kept when your pace changes', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const duration = page.getByRole('spinbutton', { name: 'Duration' });
    await duration.fill('40');
    await expect(page.locator('#duration-hint')).toHaveText('Your own time, kept if you change the distance. Empty the box to estimate it again.');
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Running pace 5 seconds faster' }).click();
    await page.getByRole('button', { name: 'Back to plan a session' }).click();
    await expect(duration).toHaveValue('40');
    // Emptying the box leaves it empty until the distance changes, then estimates from the new pace
    await duration.fill('');
    await expect(duration).toHaveValue('');
    await expect(page.locator('#duration-hint')).toHaveText('Estimated from your usual pace of 5:55/km. Change it if you like.');
    await page.getByRole('spinbutton', { name: 'Distance' }).fill('6');
    // 6 km at 5:55 is 35.5 minutes
    await expect(duration).toHaveValue('36');
  });

  test('the − and + buttons change the distance by 1 km, never below 1 km', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const distance = page.getByRole('spinbutton', { name: 'Distance' });
    const more = page.getByRole('button', { name: '1 km more' });
    const less = page.getByRole('button', { name: '1 km less' });
    // From an empty box, + gives 1 km
    await distance.fill('');
    await more.click();
    await expect(distance).toHaveValue('1');
    await more.click();
    await more.click();
    await expect(distance).toHaveValue('3');
    await expect(page.getByRole('spinbutton', { name: 'Duration' })).toHaveValue('18');
    await distance.fill('1.5');
    await less.click();
    await expect(distance).toHaveValue('1');
    await less.click();
    await expect(distance).toHaveValue('1');
  });

  test('distance starts at 5 km for running and 20 km for cycling', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const distance = page.getByRole('spinbutton', { name: 'Distance' });
    await expect(distance).toHaveValue('5');
    await page.locator('#plan-screen').getByText('Cycling').click();
    await expect(distance).toHaveValue('20');
    await page.locator('#plan-screen').getByText('Running').click();
    await expect(distance).toHaveValue('5');
  });

  test('running and cycling each remember their own last distance, even after a reload', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const distance = page.getByRole('spinbutton', { name: 'Distance' });
    const duration = page.getByRole('spinbutton', { name: 'Duration' });
    await distance.fill('10');
    await page.locator('#plan-screen').getByText('Cycling').click();
    await expect(distance).toHaveValue('20');
    await page.getByRole('button', { name: '1 km more' }).click();
    await expect(distance).toHaveValue('21');
    await page.locator('#plan-screen').getByText('Running').click();
    await expect(distance).toHaveValue('10');
    await expect(duration).toHaveValue('60');
    await page.locator('#plan-screen').getByText('Cycling').click();
    await expect(distance).toHaveValue('21');
    // Still remembered next time the app opens, on the activity last used
    await page.reload();
    await expect(page.getByRole('radio', { name: 'Cycling' })).toBeChecked();
    await expect(distance).toHaveValue('21');
    await expect(duration).toHaveValue('50');
    await page.locator('#plan-screen').getByText('Running').click();
    await expect(distance).toHaveValue('10');
  });

  test('a distance that does not make sense is not remembered', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const distance = page.getByRole('spinbutton', { name: 'Distance' });
    await distance.fill('7');
    await distance.fill('0');
    await page.locator('#plan-screen').getByText('Cycling').click();
    await page.locator('#plan-screen').getByText('Running').click();
    await expect(distance).toHaveValue('7');
    await distance.fill('');
    await page.reload();
    await expect(distance).toHaveValue('7');
  });

  test('effort shows Easy, Medium and Hard with their heart rates', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await expect(page.getByText('Effort · average heart rate')).toBeVisible();
    await expect(page.locator('.efforts label')).toHaveText([
      'Easy110–140 bpm', 'Medium140–170 bpm', 'Hard170+ bpm',
    ]);
    await expect(page.locator('input[name="effort"]:checked')).toHaveCount(0);
    await page.locator('.efforts').getByText('Medium', { exact: true }).click();
    await expect(page.getByRole('radio', { name: /Medium/ })).toBeChecked();
    await expect(page.locator('input[value="medium"] + span')).toHaveCSS('border-top-color', 'rgb(196, 167, 255)');
  });

  test('summary line for a ride on a later day', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-10-28T07:00:00Z'));
    await mockServices(page);
    await page.goto('/');
    await page.locator('#plan-screen').getByText('Cycling').click();
    await page.getByRole('radio', { name: 'Saturday 31 October' }).check({ force: true });
    await page.getByLabel('Start time').fill('17:45');
    await page.getByRole('spinbutton', { name: 'Distance' }).fill('42.5');
    await page.locator('.efforts').getByText('Medium', { exact: true }).click();
    await page.getByRole('button', { name: 'What should I wear?' }).click();
    await expect(page.locator('#summary')).toHaveText('Sat 31 Oct · 17:45 · Medium 42.5 km ride');
  });

  test('Plan a session inputs are big enough to tap and fit the screen', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    for (const target of [
      page.locator('#days label span').first(),
      page.getByLabel('Start time'),
      page.getByRole('button', { name: '1 km less' }),
      page.getByRole('button', { name: '1 km more' }),
      page.locator('.stepper .unit-input'),
      page.locator('.duration .unit-input'),
      page.locator('.efforts span').first(),
    ]) {
      const box = await target.boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
    // The number boxes fill their boxes, and tapping "km" or "min" still puts the cursor in them
    for (const name of ['Distance', 'Duration']) {
      const box = await page.getByRole('spinbutton', { name }).boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await page.locator('.stepper .unit-input span').click();
    await expect(page.getByRole('spinbutton', { name: 'Distance' })).toBeFocused();
    await page.locator('.duration .unit-input span').click();
    await expect(page.getByRole('spinbutton', { name: 'Duration' })).toBeFocused();
    await page.getByRole('spinbutton', { name: 'Distance' }).fill('123.5');
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(page.viewportSize().width);
  });

  test('opens on Plan a session, with the outfit hidden', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Plan a session' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'What should I wear?' })).toBeVisible();
    await expect(page.locator('#outfit-screen')).toBeHidden();
  });

  test('"What should I wear?" opens Your outfit, with the summary line', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-10-28T07:00:00Z'));
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page);
    await expect(page.locator('#plan-screen')).toBeHidden();
    await expect(page.locator('#summary')).toHaveText('Wed 28 Oct · 07:00 · Easy 8 km run');
    await expect(page.locator('#kit-upper')).not.toBeEmpty();
  });

  test('the back arrow returns to Plan a session, keeping your choices', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await page.locator('#plan-screen').getByText('Cycling').click();
    await openOutfit(page);
    await page.getByRole('button', { name: 'Back to plan a session' }).click();
    await expect(page.locator('#plan-screen')).toBeVisible();
    await expect(page.locator('#outfit-screen')).toBeHidden();
    await expect(page.getByRole('radio', { name: 'Cycling' })).toBeChecked();
  });

  test('the phone\'s back gesture also returns to Plan a session', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page);
    await page.goBack();
    await expect(page.locator('#plan-screen')).toBeVisible();
    await expect(page.locator('#outfit-screen')).toBeHidden();
  });

  test('buttons on both screens are big enough to tap', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const wear = await page.getByRole('button', { name: 'What should I wear?' }).boundingBox();
    expect(wear.height).toBeGreaterThanOrEqual(44);
    await openOutfit(page);
    const back = await page.getByRole('button', { name: 'Back to plan a session' }).boundingBox();
    expect(back.height).toBeGreaterThanOrEqual(44);
    expect(back.width).toBeGreaterThanOrEqual(44);
  });
});

test.describe('runs cold profile', () => {
  test.use({ geolocation: LONDON, permissions: ['geolocation'], timezoneId: 'Europe/London' });

  test('runs cold dresses you 2 °C warmer, and says so', async ({ page }) => {
    await withProfile(page, { name: 'Bradley', warmth: 'cold' });
    await mockServices(page);
    await page.goto('/');
    // Medium 5 km run: 8.1 + 2 + 1 − 2 = 9.1, shown as 9
    await openOutfit(page, { distance: '5', effort: 'Medium' });
    await expect(page.locator('#dressing-temp')).toHaveText('9°C');
    await expect(page.locator('#dressing-parts li')).toHaveText([
      'Feels like 8°',
      '+1° for 5 km',
      'Medium +2° · Runs cold −2°',
      'From your previous feedback: no change yet',
    ]);
  });
});

test.describe('with location blocked', () => {
  test.use({ timezoneId: 'Europe/London' });

  test('uses central London and says so', async ({ page }) => {
    await withProfile(page);
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = (success, error) => error({ code: 1, message: 'denied' });
    });
    const requests = await mockServices(page);
    await page.goto('/');
    await expect(page.locator('#location-name')).toHaveText('Central London');
    await expect(page.locator('#status')).toHaveText(
      'We couldn\'t get your location, so we\'re using central London. Tap Change to pick a town.'
    );
    // You can still pick a town, but you don't have to
    await expect(page.getByRole('searchbox', { name: 'Town or city' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Change', exact: true })).toBeVisible();

    await openOutfit(page);
    await expect(page.locator('#place-note')).toHaveText(
      'Forecast for central London, as we couldn\'t get your location.'
    );
    await expect(page.locator('#reading-temperature')).toHaveText('10°C');
    expect(requests[0].searchParams.get('latitude')).toBe(CENTRAL_LONDON.latitude);
    expect(requests[0].searchParams.get('longitude')).toBe(CENTRAL_LONDON.longitude);
  });

  test('uses central London when the phone can\'t share a location at all', async ({ page }) => {
    await withProfile(page);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'geolocation', { value: undefined });
    });
    await mockServices(page);
    await page.goto('/');
    await expect(page.locator('#location-name')).toHaveText('Central London');
    await openOutfit(page);
    await expect(page.locator('#place-note')).toHaveText(
      'Forecast for central London, as we couldn\'t get your location.'
    );
  });

  test('waits for your location before fetching the forecast', async ({ page }) => {
    await withProfile(page);
    // The phone takes its time to answer
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = (success) => {
        window.answerLocation = () => success({ coords: { latitude: 51.5, longitude: -0.12 } });
      };
    });
    const requests = await mockServices(page);
    await page.goto('/');
    await openOutfit(page);
    await expect(page.locator('#weather-status')).toHaveText('Finding your location…');
    expect(requests).toHaveLength(0);
    await page.evaluate(() => window.answerLocation());
    await expect(page.locator('#reading-temperature')).toHaveText('10°C');
    expect(requests[0].searchParams.get('latitude')).toBe('51.5');
  });
});

test.describe('feedback', () => {
  test.use({ geolocation: LONDON, permissions: ['geolocation'], timezoneId: 'Europe/London' });
  test.beforeEach(async ({ page }) => {
    await withProfile(page);
  });

  // Sets the phone's clock, e.g. '2026-11-02T09:00'
  async function setClock(page, time) {
    await page.clock.install({ time: new Date(`${time}:00Z`) });
  }

  // What's saved on the phone
  async function saved(page) {
    return page.evaluate(() => JSON.parse(localStorage.getItem('what-to-wear')));
  }

  const buttons = (page) => page.locator('#feedback-buttons');

  test('not asked before the session has finished, and says when it will be', async ({ page }) => {
    // 8 km at 07:00 takes 48 minutes, so it finishes at 07:48
    await setClock(page, '2026-11-02T07:30');
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { time: '07:00' });
    await expect(page.locator('#kit-upper')).not.toBeEmpty();
    await expect(page.getByRole('heading', { name: 'How did the outfit feel?' })).toBeVisible();
    await expect(page.locator('#feedback-wait')).toHaveText('You can rate it once you\'ve finished, from 07:48.');
    await expect(buttons(page)).toBeHidden();
  });

  test('a session on a later day says which day', async ({ page }) => {
    await setClock(page, '2026-11-02T07:30');
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { day: 'Wednesday 4 November', time: '18:00' });
    await expect(page.locator('#feedback-wait')).toHaveText('You can rate it once you\'ve finished, from Wed 4 Nov, 18:48.');
  });

  test('the buttons appear once the session finishes, if the outfit is left open', async ({ page }) => {
    await setClock(page, '2026-11-02T07:40');
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { time: '07:00' });
    await expect(page.locator('#feedback-wait')).toBeVisible();
    await page.clock.fastForward('10:00');
    await expect(buttons(page)).toBeVisible();
    await expect(page.locator('#feedback-wait')).toBeHidden();
  });

  test('asked once finished: Too hot, Perfect, Too cold, big enough to tap', async ({ page }) => {
    await setClock(page, '2026-11-02T09:00');
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { time: '07:00' });
    await expect(buttons(page).getByRole('button')).toHaveText(['Too hot', 'Perfect', 'Too cold']);
    for (const button of await buttons(page).getByRole('button').all()) {
      const box = await button.boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    // Ends exactly at 07:48 counts as finished
    await page.goBack();
    await openOutfit(page, { time: '08:12' });
    await expect(buttons(page)).toBeVisible();
    await page.goBack();
    await openOutfit(page, { time: '08:13' });
    await expect(buttons(page)).toBeHidden();
  });

  test('Too hot moves the running offset +0.5 °C, saved with the forecast and session', async ({ page }) => {
    await setClock(page, '2026-11-02T09:00');
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { time: '07:00', effort: 'Medium' });
    await page.getByRole('button', { name: 'Too hot' }).click();
    await expect(page.locator('#feedback-thanks')).toHaveText('Thanks! Next time we\'ll dress you 0.5° lighter for runs. Small nudges add up: your kit changes once they cross one of your rules of thumb.');
    await expect(buttons(page)).toBeHidden();
    const data = await saved(page);
    expect(data.offsets).toEqual({ running: 0.5, cycling: 0 });
    expect(data.ratings).toHaveLength(1);
    const r = data.ratings[0];
    expect(r).toMatchObject({
      rating: 'hot', activity: 'running', start: '2026-11-02T07:00', distance: 8, duration: 48,
      effort: 'medium', warmth: 'neutral', dressingTemp: 12, learnedBefore: 0, learnedAfter: 0.5,
    });
    // Also saved with the rules of thumb that picked the outfit
    expect(r.rules).toEqual({ vest: 16, tshirt: 11, longSleeve: 6, shorts: 8, headband: 8, hat: 4, gloves: 7 });
    expect(r.forecast.start).toMatchObject({ time: '07:00', temperature: 10.2, feelsLike: 8.1, humidity: 82 });
    expect(r.forecast.hours.length).toBeGreaterThan(0);
  });

  test('the next outfit uses the learned offset, and shows it', async ({ page }) => {
    await setClock(page, '2026-11-02T09:00');
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { time: '07:00' });
    // Feels like 8 + 2 for 8 km = 10
    await expect(page.locator('#dressing-temp')).toHaveText('10°C');
    await page.getByRole('button', { name: 'Too hot' }).click();
    // The outfit you rated stays as it was
    await expect(page.locator('#dressing-temp')).toHaveText('10°C');
    await page.goBack();
    await openOutfit(page, { time: '12:00' });
    // 10.1 + 0.5 = 10.6, rounded to 11
    await expect(page.locator('#dressing-temp')).toHaveText('11°C');
    await expect(page.locator('#dressing-parts li').last()).toHaveText('From your previous feedback: 0.5° lighter');
  });

  test('Too cold moves it −0.5 °C, Perfect leaves it, and running and cycling are separate', async ({ page }) => {
    await setClock(page, '2026-11-02T20:00');
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { time: '07:00' });
    await page.getByRole('button', { name: 'Too cold' }).click();
    await expect(page.locator('#feedback-thanks')).toHaveText('Thanks! Next time we\'ll dress you 0.5° warmer for runs. Small nudges add up: your kit changes once they cross one of your rules of thumb.');
    await page.goBack();
    await openOutfit(page, { time: '09:00' });
    await page.getByRole('button', { name: 'Perfect' }).click();
    await expect(page.locator('#feedback-thanks')).toHaveText('Thanks! Next time we\'ll dress you the same way for runs.');
    await page.goBack();
    await page.locator('#plan-screen label').filter({ hasText: 'Cycling' }).click();
    await openOutfit(page, { time: '11:00' });
    await page.getByRole('button', { name: 'Too hot' }).click();
    await expect(page.locator('#feedback-thanks')).toHaveText('Thanks! Next time we\'ll dress you 0.5° lighter for rides. Small nudges add up: your kit changes once they cross one of your rules of thumb.');
    const data = await saved(page);
    expect(data.offsets).toEqual({ running: -0.5, cycling: 0.5 });
    expect(data.ratings.map((r) => r.rating)).toEqual(['cold', 'perfect', 'hot']);
  });

  test('stops at +5 °C and says so', async ({ page }) => {
    await page.addInitScript(() => {
      const data = JSON.parse(localStorage.getItem('what-to-wear'));
      if (!data.offsets) localStorage.setItem('what-to-wear', JSON.stringify({ ...data, offsets: { running: 5, cycling: 0 } }));
    });
    await setClock(page, '2026-11-02T09:00');
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { time: '07:00' });
    await expect(page.locator('#dressing-parts li').last()).toHaveText('From your previous feedback: 5° lighter');
    await page.getByRole('button', { name: 'Too hot' }).click();
    await expect(page.locator('#feedback-thanks')).toHaveText('Thanks! That\'s saved, but we already dress you 5° lighter for runs, the most we go. You can reset it in Settings.');
    expect((await saved(page)).offsets.running).toBe(5);
  });

  test('stops at −5 °C, and a minus offset reads as warmer', async ({ page }) => {
    await page.addInitScript(() => {
      const data = JSON.parse(localStorage.getItem('what-to-wear'));
      if (!data.offsets) localStorage.setItem('what-to-wear', JSON.stringify({ ...data, offsets: { running: -5, cycling: 0 } }));
    });
    await setClock(page, '2026-11-02T09:00');
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { time: '07:00' });
    await expect(page.locator('#dressing-parts li').last()).toHaveText('From your previous feedback: 5° warmer');
    await page.getByRole('button', { name: 'Too cold' }).click();
    await expect(page.locator('#feedback-thanks')).toHaveText('Thanks! That\'s saved, but we already dress you 5° warmer for runs, the most we go. You can reset it in Settings.');
    expect((await saved(page)).offsets.running).toBe(-5);
  });

  test('each session is rated only once', async ({ page }) => {
    await setClock(page, '2026-11-02T09:00');
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { time: '07:00' });
    await page.getByRole('button', { name: 'Too hot' }).click();
    await page.goBack();
    await openOutfit(page, { time: '07:00' });
    await expect(page.locator('#feedback-thanks')).toHaveText('You rated this outfit Too hot.');
    await expect(buttons(page)).toBeHidden();
    expect((await saved(page)).ratings).toHaveLength(1);
  });

  test('once rated, "Plan your next activity" goes back to Plan a session', async ({ page }) => {
    await setClock(page, '2026-11-02T09:00');
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { time: '07:00' });
    const next = page.getByRole('button', { name: 'Plan your next activity' });
    // Not shown until you've rated it
    await expect(next).toBeHidden();
    await page.getByRole('button', { name: 'Perfect' }).click();
    await expect(next).toBeVisible();
    const box = await next.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    await next.click();
    await expect(page.locator('#plan-screen')).toBeVisible();
    await expect(page.locator('#outfit-screen')).toBeHidden();
    // Also there when you come back to an outfit you've already rated
    await openOutfit(page, { time: '07:00' });
    await expect(page.locator('#feedback-thanks')).toHaveText('You rated this outfit Perfect.');
    await expect(next).toBeVisible();
  });

  test('after the session, Plan a session asks how it went, and reopens the outfit to rate', async ({ page }) => {
    await setClock(page, '2026-11-02T06:30');
    const requests = await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { time: '07:00' });
    await expect(page.locator('#kit-upper')).toHaveText('Long sleeve');
    await page.goBack();
    // Not finished yet, so not asked
    await expect(page.locator('#last-session')).toBeHidden();

    // Later, the app is opened again
    await page.clock.setSystemTime(new Date('2026-11-02T08:30:00Z'));
    await page.reload();
    await expect(page.locator('#last-session')).toBeVisible();
    await expect(page.locator('#last-session-text')).toHaveText('How did the outfit feel for your run? Mon 2 Nov · 07:00 · Easy 8 km run');
    await page.getByRole('button', { name: 'Rate it' }).click();
    await expect(page.locator('#summary')).toHaveText('Mon 2 Nov · 07:00 · Easy 8 km run');
    // The same outfit, from the forecast you dressed for, without asking for the weather again
    await expect(page.locator('#kit-upper')).toHaveText('Long sleeve');
    expect(requests).toHaveLength(1);
    await page.getByRole('button', { name: 'Perfect' }).click();
    await page.goBack();
    await expect(page.locator('#last-session')).toBeHidden();
  });

  test('"Not now" stops asking about that session', async ({ page }) => {
    await setClock(page, '2026-11-02T06:30');
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { time: '07:00' });
    await page.goBack();
    await page.clock.setSystemTime(new Date('2026-11-02T08:30:00Z'));
    await page.reload();
    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(page.locator('#last-session')).toBeHidden();
    await page.reload();
    await expect(page.locator('#last-session')).toBeHidden();
    expect((await saved(page)).ratings || []).toHaveLength(0);
  });

  test('sessions finished more than 3 days ago aren\'t asked about', async ({ page }) => {
    await setClock(page, '2026-11-02T06:30');
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { time: '07:00' });
    await page.goBack();
    await page.clock.setSystemTime(new Date('2026-11-06T08:00:00Z'));
    await page.reload();
    await expect(page.locator('#last-session')).toBeHidden();
  });
});

test.describe('settings', () => {
  test.use({ geolocation: LONDON, permissions: ['geolocation'], timezoneId: 'Europe/London' });

  // Opens the page with something already saved, e.g. learned offsets, then taps the cog
  async function openSettings(page, extra = {}) {
    await page.addInitScript((saved) => {
      if (!localStorage.getItem('what-to-wear')) {
        localStorage.setItem('what-to-wear', JSON.stringify({ profile: { name: 'Bradley', warmth: 'neutral' }, ...saved }));
      }
    }, extra);
    await mockServices(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  }

  async function saved(page) {
    return page.evaluate(() => JSON.parse(localStorage.getItem('what-to-wear')));
  }

  // The rules of thumb as shown, e.g. ['Vest 16°C and above', ...]
  async function ruleRows(page) {
    return page.locator('#rules .rule-button').evaluateAll((buttons) => buttons.map((b) =>
      [...b.children].map((c) => c.textContent).join(' ')));
  }

  const rule = (page, item) => page.locator('#rules .rule-button').filter({ has: page.getByText(item, { exact: true }) });

  test('the cog is on Plan a session only, big enough to tap, and the back arrow returns', async ({ page }) => {
    await mockServices(page);
    await withProfile(page);
    await page.goto('/');
    const cog = page.getByRole('button', { name: 'Settings' });
    const box = await cog.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByRole('button', { name: 'Change your details' })).toHaveCount(0);

    await cog.click();
    await expect(page.locator('#settings-screen')).toBeVisible();
    await expect(page.locator('#plan-screen')).toBeHidden();
    await expect(cog).toBeHidden();
    await page.getByRole('button', { name: 'Back to plan a session' }).click();
    await expect(page.locator('#plan-screen')).toBeVisible();
    await expect(page.locator('#settings-screen')).toBeHidden();

    // The phone's back gesture does the same
    await cog.click();
    await page.goBack();
    await expect(page.locator('#plan-screen')).toBeVisible();

    // No cog on Your outfit
    await openOutfit(page);
    await expect(cog).toBeHidden();
  });

  test('profile: shows your name, hot or cold, and units', async ({ page }) => {
    await openSettings(page);
    await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Bradley');
    await expect(page.getByRole('radio', { name: 'Neutral' })).toBeChecked();
    await expect(page.locator('#settings-units')).toHaveText('°C · km/h · km');
  });

  test('profile: changing your name and hot or cold is saved, and used', async ({ page }) => {
    await openSettings(page);
    await page.getByRole('textbox', { name: 'Name' }).fill('Brad');
    await page.locator('#settings-screen').getByText('Runs cold', { exact: true }).click();
    await page.getByRole('button', { name: 'Back to plan a session' }).click();
    await expect(page.locator('#greeting')).toHaveText('Hello Brad!');
    expect((await saved(page)).profile).toEqual({ name: 'Brad', warmth: 'cold' });

    // Runs cold adds −2°: feels like 8 + 2 for 8 km − 2 = 8
    await openOutfit(page);
    await expect(page.locator('#dressing-temp')).toHaveText('8°C');

    await page.reload();
    await expect(page.locator('#greeting')).toHaveText('Hello Brad!');
  });

  test('profile: an empty name isn\'t saved, and the old one comes back', async ({ page }) => {
    await openSettings(page);
    const name = page.getByRole('textbox', { name: 'Name' });
    await name.fill('');
    await name.blur();
    await expect(page.locator('#settings-name-error')).toBeVisible();
    await expect(name).toHaveValue('Bradley');
    expect((await saved(page)).profile.name).toBe('Bradley');
  });

  test('your usual pace: changed in Settings, used for the duration, and remembered', async ({ page }) => {
    await openSettings(page);
    const settings = page.locator('#settings-screen');
    const running = settings.getByRole('status', { name: 'Running pace' });
    const cycling = settings.getByRole('status', { name: 'Cycling speed' });
    await expect(running).toHaveText('6:00 /km');
    await expect(cycling).toHaveText('25 km/h');
    await settings.getByRole('button', { name: 'Running pace 5 seconds slower' }).click();
    await expect(running).toHaveText('6:05 /km');
    for (let i = 0; i < 5; i++) await settings.getByRole('button', { name: 'Cycling speed 1 km/h faster' }).click();
    await expect(cycling).toHaveText('30 km/h');
    await settings.getByRole('button', { name: 'Cycling speed 1 km/h slower' }).click();
    await expect(cycling).toHaveText('29 km/h');
    expect((await saved(page)).pace).toEqual({ running: 365, cycling: 29 });

    await page.getByRole('button', { name: 'Back to plan a session' }).click();
    // 5 km at 6:05/km is 30.4 minutes
    const duration = page.getByRole('spinbutton', { name: 'Duration' });
    await expect(duration).toHaveValue('30');
    await page.getByRole('spinbutton', { name: 'Distance' }).fill('10');
    await expect(duration).toHaveValue('61');
    await expect(page.locator('#duration-hint')).toHaveText('Estimated from your usual pace of 6:05/km. Change it if you like.');
    // 20 km at 29 km/h is 41.4 minutes
    await page.locator('#plan-screen').getByText('Cycling').click();
    await expect(duration).toHaveValue('41');

    await page.reload();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(running).toHaveText('6:05 /km');
    await expect(cycling).toHaveText('29 km/h');
  });

  test('your usual pace stops at 3:00 to 15:00 /km and 5 to 60 km/h', async ({ page }) => {
    await openSettings(page, { pace: { running: 185, cycling: 59 } });
    const settings = page.locator('#settings-screen');
    const faster = settings.getByRole('button', { name: 'Running pace 5 seconds faster' });
    await expect(faster).toBeEnabled();
    await faster.click();
    await expect(settings.getByRole('status', { name: 'Running pace' })).toHaveText('3:00 /km');
    await expect(faster).toBeDisabled();
    const quicker = settings.getByRole('button', { name: 'Cycling speed 1 km/h faster' });
    await quicker.click();
    await expect(settings.getByRole('status', { name: 'Cycling speed' })).toHaveText('60 km/h');
    await expect(quicker).toBeDisabled();
    expect((await saved(page)).pace).toEqual({ running: 180, cycling: 60 });
  });

  test('your usual pace: the slow ends are greyed out too, and a saved pace that makes no sense is ignored', async ({ page }) => {
    await openSettings(page, { pace: { running: 900, cycling: 'fast' } });
    const settings = page.locator('#settings-screen');
    await expect(settings.getByRole('status', { name: 'Running pace' })).toHaveText('15:00 /km');
    await expect(settings.getByRole('button', { name: 'Running pace 5 seconds slower' })).toBeDisabled();
    await expect(settings.getByRole('status', { name: 'Cycling speed' })).toHaveText('25 km/h');
  });

  test('what the app has learned, in plain words', async ({ page }) => {
    await openSettings(page, { offsets: { running: 1.5, cycling: -0.5 } });
    const rows = page.locator('#learned .learned-row');
    await expect(rows.nth(0)).toContainText('Running · +1.5°C');
    await expect(rows.nth(0)).toContainText('You run about 1.5 °C warmer than average');
    await expect(rows.nth(1)).toContainText('Cycling · −0.5°C');
    await expect(rows.nth(1)).toContainText('You ride about 0.5 °C cooler than average');
  });

  test('explains how learning works', async ({ page }) => {
    await openSettings(page);
    const note = page.locator('#settings-screen .how-learning');
    await expect(note.locator('strong')).toHaveText('How learning works');
    // The heading above the learned rows is purple, bold and the same size as "Running" below it
    const heading = page.locator('#settings-learned-label');
    await expect(heading).toHaveText('What the app has learned');
    await expect(heading).toHaveCSS('color', 'rgb(196, 167, 255)');
    await expect(heading).toHaveCSS('font-weight', '700');
    const running = page.locator('#learned .learned-row strong').first();
    await expect(heading).toHaveCSS('font-size', await running.evaluate((e) => getComputedStyle(e).fontSize));
    // A purple line under it, halfway across
    const line = await heading.evaluate((e) => {
      const after = getComputedStyle(e, '::after');
      return { width: parseFloat(after.width), color: after.backgroundColor, full: e.getBoundingClientRect().width };
    });
    expect(line.color).toBe('rgb(196, 167, 255)');
    expect(line.width).toBeCloseTo(line.full / 2, 0);
    await expect(note.locator('li')).toHaveText([
      'Too hot → future outfits 0.5° lighter.',
      'Perfect → no change.',
      'Too cold → future outfits 0.5° warmer.',
    ]);
    await expect(note).toContainText('Running and cycling learn separately, up to 5° either way, and you can reset any time.');
  });

  test('Reset sets one activity\'s learned offset to 0, and the next outfit uses it', async ({ page }) => {
    await openSettings(page, { offsets: { running: 1.5, cycling: 2 } });
    const reset = page.getByRole('button', { name: 'Reset running to 0' });
    expect((await reset.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await reset.click();
    const rows = page.locator('#learned .learned-row');
    await expect(rows.nth(0)).toContainText('Running · 0.0°C');
    await expect(rows.nth(0)).toContainText('No adjustment yet');
    await expect(rows.nth(1)).toContainText('Cycling · +2.0°C');
    expect((await saved(page)).offsets).toEqual({ running: 0, cycling: 2 });

    await page.getByRole('button', { name: 'Reset cycling to 0' }).click();
    expect((await saved(page)).offsets).toEqual({ running: 0, cycling: 0 });

    await page.getByRole('button', { name: 'Back to plan a session' }).click();
    await openOutfit(page);
    await expect(page.locator('#dressing-parts li').last()).toHaveText('From your previous feedback: no change yet');
  });

  test('rules of thumb: running and cycling tabs show the starting rules', async ({ page }) => {
    await openSettings(page);
    await expect(page.getByRole('radio', { name: 'Running' })).toBeChecked();
    expect(await ruleRows(page)).toEqual([
      'Vest 16°C and above', 'T-shirt 11 to 15°C', 'Long sleeve 6 to 10°C', 'Long sleeve + gilet 5°C and below',
      'Shorts 8°C and above', 'Headband 4 to 8°C', 'Hat Below 4°C', 'Gloves Below 7°C',
    ]);
    await page.locator('#settings-screen').getByText('Cycling', { exact: true }).click();
    expect(await ruleRows(page)).toEqual([
      'Short sleeve 18°C and above', 'Short sleeve + base layer 13 to 17°C', 'Long sleeve + base layer 8 to 12°C',
      'Long sleeve + gilet 7°C and below', 'Shorts 12°C and above', 'Buff Below 8°C', 'Gloves Below 10°C',
    ]);
    await expect(page.locator('#settings-screen')).toContainText('Temperatures are dressing temperatures. Tap a row to change it.');
  });

  test('rules of thumb: tap a row and change it; the outfit follows, and it\'s remembered', async ({ page }) => {
    await openSettings(page);
    await rule(page, 'Shorts').click();
    const up = page.getByRole('button', { name: 'Shorts 1° warmer' });
    for (const button of [up, page.getByRole('button', { name: 'Shorts 1° colder' })]) {
      const box = await button.boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await up.click();
    await up.click();
    await up.click();
    await expect(rule(page, 'Shorts')).toContainText('11°C and above');
    expect((await saved(page)).rules.running.shorts).toBe(11);

    // Feels like 8 + 2 for 8 km = 10: shorts with the starting rules, tights now shorts start at 11
    await page.getByRole('button', { name: 'Back to plan a session' }).click();
    await openOutfit(page);
    await expect(page.locator('#kit-lower')).toHaveText('Tights');

    await page.reload();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(rule(page, 'Shorts')).toContainText('11°C and above');
  });

  test('rules of thumb: a row moves its neighbour, and can\'t go past it', async ({ page }) => {
    await openSettings(page);
    // Long sleeve + gilet is the other side of the long sleeve's number
    await rule(page, 'Long sleeve + gilet').click();
    await page.getByRole('button', { name: 'Long sleeve + gilet 1° colder' }).click();
    await expect(rule(page, 'Long sleeve + gilet')).toContainText('4°C and below');
    await expect(rule(page, 'Long sleeve')).toContainText('5 to 10°C');

    // T-shirt can go up to 15, then it would meet the vest
    await rule(page, 'T-shirt').click();
    await expect(page.getByRole('button', { name: 'Long sleeve + gilet 1° colder' })).toHaveCount(0);
    const up = page.getByRole('button', { name: 'T-shirt 1° warmer' });
    for (let i = 0; i < 4; i++) await up.click();
    await expect(rule(page, 'T-shirt')).toContainText('15°C');
    await expect(rule(page, 'Long sleeve')).toContainText('5 to 14°C');
    await expect(up).toBeDisabled();
  });

  test('rules of thumb: back to the starting rules, one activity at a time', async ({ page }) => {
    await openSettings(page, {
      rules: {
        running: { vest: 18, tshirt: 11, longSleeve: 6, shorts: 10, headband: 8, hat: 4, gloves: 7 },
        cycling: { shortSleeve: 18, baseLayer: 13, longSleeve: 8, shorts: 14, buff: 8, gloves: 10 },
      },
    });
    await expect(rule(page, 'Vest')).toContainText('18°C and above');
    await page.getByRole('button', { name: 'Back to the starting rules' }).click();
    await expect(rule(page, 'Vest')).toContainText('16°C and above');
    await expect(page.getByRole('button', { name: 'Back to the starting rules' })).toBeDisabled();
    const data = await saved(page);
    expect(data.rules.running.shorts).toBe(8);
    expect(data.rules.cycling.shorts).toBe(14);
  });

  test('on a narrow screen (iPhone Display Zoom), the pace − and + stay inside their card', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    // The slowest running pace and fastest cycling speed are the widest numbers
    await openSettings(page, { pace: { running: 900, cycling: 60 } });
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(320);
    for (const stepper of await page.locator('#settings-screen .pace-stepper').all()) {
      const fits = await stepper.evaluate((e) => {
        const row = e.closest('.settings-row').getBoundingClientRect();
        const box = e.getBoundingClientRect();
        return box.left >= row.left && box.right <= row.right + 0.5;
      });
      expect(fits).toBe(true);
    }
  });

  test('settings fit the screen and don\'t scroll sideways', async ({ page }) => {
    await openSettings(page, { offsets: { running: -4.5, cycling: 5 } });
    await rule(page, 'Long sleeve + gilet').click();
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(page.viewportSize().width);
    for (const button of await page.locator('#settings-screen button').all()) {
      const box = await button.boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });
});

// T2: installing on Android, and the "Add it to your home screen" tip in the browser
test.describe('add to home screen', () => {
  test.use({ geolocation: LONDON, permissions: ['geolocation'], timezoneId: 'Europe/London' });

  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
  const LAPTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

  // Pretends the app was opened from the home screen: iPhone says navigator.standalone, Android says display-mode
  async function fromHomeScreen(page, how) {
    await page.addInitScript((how) => {
      if (how === 'iphone') Object.defineProperty(navigator, 'standalone', { get: () => true });
      else {
        const real = window.matchMedia.bind(window);
        window.matchMedia = (query) => (query === '(display-mode: standalone)'
          ? { matches: true, media: query, addEventListener() {}, removeEventListener() {} } : real(query));
      }
    }, how);
  }

  const hint = (page) => page.getByRole('complementary', { name: 'Add it to your home screen' });

  test('Android gets a description file with the name, colours, full screen and icons', async ({ page, request }) => {
    await mockServices(page);
    await page.goto('/');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    const manifest = await (await request.get(href)).json();
    expect(manifest.name).toBe('What to wear');
    expect(manifest.short_name).toBe('What to wear');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.background_color).toBe('#0E0E12');
    expect(manifest.theme_color).toBe('#0E0E12');

    // A 192 and a 512 icon, plus one Android can crop to a circle, each really that size
    const sizes = manifest.icons.map((icon) => `${icon.sizes} ${icon.purpose}`);
    expect(sizes).toEqual(expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']));
    for (const icon of manifest.icons) {
      const size = await page.evaluate(async (src) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        return `${image.naturalWidth}x${image.naturalHeight}`;
      }, icon.src);
      expect(size).toBe(icon.sizes);
    }
  });

  test('in the browser, the tip shows on Getting to know you and on Plan a session', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    await expect(page.getByText('Getting to know you')).toBeVisible();
    await expect(hint(page)).toBeVisible();
    await page.getByLabel('Your name').fill('Bradley');
    await page.getByRole('button', { name: "Let's go" }).click();
    await expect(page.getByText('Hello Bradley!')).toBeVisible();
    await expect(hint(page)).toBeVisible();
  });

  test('the tip is not on Your outfit or Settings', async ({ page }) => {
    await mockServices(page);
    await withProfile(page);
    await page.goto('/');
    await expect(hint(page)).toBeVisible();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(hint(page)).toBeHidden();
    await page.goBack();
    await expect(hint(page)).toBeVisible();
    await fillSession(page);
    await page.getByRole('button', { name: 'What should I wear?' }).click();
    await expect(page.locator('#kit-upper')).not.toBeEmpty();
    await expect(hint(page)).toBeHidden();
  });

  test('closing the tip keeps it closed, even after reopening, and keeps everything saved', async ({ page }) => {
    await mockServices(page);
    await withProfile(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Close the home screen tip' }).click();
    await expect(hint(page)).toBeHidden();
    await page.reload();
    await expect(page.getByText('Hello Bradley!')).toBeVisible();
    await expect(hint(page)).toBeHidden();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('what-to-wear')));
    expect(saved.installHintClosed).toBe(true);
    expect(saved.profile).toEqual({ name: 'Bradley', warmth: 'neutral' });
  });

  test('the close button is at least 44 px to tap', async ({ page }) => {
    await mockServices(page);
    await page.goto('/');
    const box = await page.getByRole('button', { name: 'Close the home screen tip' }).boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  });

  test('the tip fits a narrow phone without scrolling sideways', async ({ page }) => {
    await mockServices(page);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/');
    await expect(hint(page)).toBeVisible();
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(320);
  });

  for (const how of ['iphone', 'android']) {
    test(`no tip when opened from the home screen (${how})`, async ({ page }) => {
      await mockServices(page);
      await withProfile(page);
      await fromHomeScreen(page, how);
      await page.goto('/');
      await expect(page.getByText('Hello Bradley!')).toBeVisible();
      await expect(hint(page)).toBeHidden();
    });
  }

  test('saved data from before this release still loads, and the tip shows once', async ({ page }) => {
    await mockServices(page);
    await page.addInitScript(() => {
      if (!localStorage.getItem('what-to-wear')) {
        localStorage.setItem('what-to-wear', JSON.stringify({
          profile: { name: 'Sam', warmth: 'hot' }, offsets: { running: 1.5, cycling: 0 }, ratings: [],
        }));
      }
    });
    await page.goto('/');
    await expect(page.getByText('Hello Sam!')).toBeVisible();
    await expect(hint(page)).toBeVisible();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('what-to-wear')));
    expect(saved.offsets.running).toBe(1.5);
  });

  test.describe('on an iPhone', () => {
    test.use({ userAgent: IPHONE });
    test('shows only the Safari steps', async ({ page }) => {
      await mockServices(page);
      await page.goto('/');
      await expect(hint(page)).toContainText('On iPhone, in Safari: tap Share');
      await expect(hint(page)).toContainText('then Add to Home Screen');
      await expect(page.locator('#install-android')).toBeHidden();
    });
  });

  test.describe('on Android', () => {
    test.use({ userAgent: ANDROID });
    test('shows only the Chrome steps', async ({ page }) => {
      await mockServices(page);
      await page.goto('/');
      await expect(hint(page)).toContainText('On Android, in Chrome: tap the ⋮ menu, then Add to Home screen or Install app');
      await expect(page.locator('#install-iphone')).toBeHidden();
    });
  });

  test.describe('on a laptop', () => {
    test.use({ userAgent: LAPTOP });
    test('shows both, as it can\'t tell which phone you have', async ({ page }) => {
      await mockServices(page);
      await page.goto('/');
      await expect(page.locator('#install-iphone')).toBeVisible();
      await expect(page.locator('#install-android')).toBeVisible();
    });
  });
});

test.describe('send my ratings', () => {
  test.use({ geolocation: LONDON, permissions: ['geolocation'], timezoneId: 'Europe/London' });

  // Replaces the phone's share sheet and copy with stand-ins that remember what they were given.
  // share: 'works', 'cancelled', 'fails' or 'missing'. copy: true if copying works.
  async function fakePhone(page, { share = 'works', copy = true } = {}) {
    await page.addInitScript(({ share, copy }) => {
      window.shared = [];
      window.copied = [];
      if (share === 'missing') {
        delete Navigator.prototype.share;
      } else {
        Navigator.prototype.share = async (data) => {
          if (share === 'cancelled') throw new DOMException('Share cancelled', 'AbortError');
          if (share === 'fails') throw new DOMException('Not allowed', 'NotAllowedError');
          window.shared.push(data);
        };
      }
      Object.defineProperty(Navigator.prototype, 'clipboard', {
        configurable: true,
        get: () => ({
          writeText: async (text) => {
            if (!copy) throw new DOMException('Not allowed', 'NotAllowedError');
            window.copied.push(text);
          },
        }),
      });
    }, { share, copy });
  }

  // Rates an easy 8 km run at 07:00 on Mon 2 Nov "Too hot", then opens Settings
  async function rateThenOpenSettings(page) {
    await page.clock.install({ time: new Date('2026-11-02T09:00:00Z') });
    await withProfile(page);
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { time: '07:00' });
    await page.getByRole('button', { name: 'Too hot' }).click();
    await page.goBack();
    await page.getByRole('button', { name: 'Settings' }).click();
  }

  const sendButton = (page) => page.getByRole('button', { name: 'Send my ratings' });

  test('opens the share sheet with the profile, pace, learned offsets and each rating, without your name', async ({ page }) => {
    await fakePhone(page);
    await rateThenOpenSettings(page);
    const box = await sendButton(page).boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    await sendButton(page).click();
    const shared = await page.evaluate(() => window.shared);
    expect(shared).toHaveLength(1);
    expect(shared[0].title).toBe('What to wear: my ratings');
    const text = shared[0].text;
    const version = await page.locator('meta[name="app-version"]').getAttribute('content');
    // Feels like 8.1 + 2 for 8 km = 10 → Long sleeve, Shorts; gusts 25, rain 10%, 80% cloud
    expect(text).toBe([
      'What to wear: my ratings',
      `Version ${version}`,
      '',
      'Hot or cold: Neutral',
      'Usual pace: running 6:00/km · cycling 25 km/h',
      'Learned from ratings: running +0.5°C · cycling 0.0°C',
      '(plus means dressed lighter, minus means dressed warmer)',
      '',
      'Ratings (1)',
      '',
      '1. Mon 2 Nov 2026, 07:00 · Run · Too hot',
      'Easy · 8 km · 48 min · Neutral',
      'Forecast: 10°C, feels like 8°C · wind 12 km/h, gusts 25 km/h · rain 10% · cloud 80% · humidity 82% · daylight',
      'Dressing temp: 10°C · learned before: 0.0°C',
      'Outfit: Long sleeve, Shorts',
    ].join('\n'));
    expect(text).not.toContain('Bradley');
    expect(text).not.toMatch(/@/);
    // Shared, so nothing to say and nothing copied
    await expect(page.locator('#send-status')).toBeHidden();
    expect(await page.evaluate(() => window.copied)).toEqual([]);
  });

  test('the outfit is worked out with the rules of thumb saved with each rating, for runs and rides', async ({ page }) => {
    await fakePhone(page);
    const forecast = {
      start: { time: '07:00', temperature: 20, feelsLike: 20, windSpeed: 10, gusts: 45, rainChance: 0,
        cloudCover: 10, isDay: true, humidity: 50 },
      hours: [], worstGusts: 45, worstRainChance: 60,
    };
    await page.addInitScript((forecast) => {
      localStorage.setItem('what-to-wear', JSON.stringify({
        profile: { name: 'Bradley', warmth: 'cold' },
        offsets: { running: 0, cycling: -1.5 },
        pace: { running: 330, cycling: 28 },
        ratings: [
          // 11 is a T-shirt with the starting rules, but this rating's rules moved the vest down to 11
          { id: 'a', rating: 'perfect', activity: 'running', start: '2026-11-03T07:00', distance: 5, duration: 30,
            effort: 'hard', warmth: 'cold', dressingTemp: 11, forecast, learnedBefore: 0, learnedAfter: 0,
            rules: { vest: 11, tshirt: 10, longSleeve: 6, shorts: 8, headband: 8, hat: 4, gloves: 7 } },
          // Saved without rules of thumb, so the starting rules are used
          { id: 'b', rating: 'cold', activity: 'cycling', start: '2026-11-04T18:30', distance: 30, duration: 64,
            effort: 'medium', warmth: 'cold', dressingTemp: 7, forecast, learnedBefore: -1, learnedAfter: -1.5 },
        ],
      }));
    }, forecast);
    await mockServices(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings' }).click();
    await sendButton(page).click();
    const text = (await page.evaluate(() => window.shared))[0].text;
    expect(text).toContain('Hot or cold: Runs cold');
    expect(text).toContain('Usual pace: running 5:30/km · cycling 28 km/h');
    expect(text).toContain('Learned from ratings: running 0.0°C · cycling −1.5°C');
    expect(text).toContain('Ratings (2)');
    expect(text).toContain('1. Tue 3 Nov 2026, 07:00 · Run · Perfect\nHard · 5 km · 30 min · Runs cold');
    // Gusts 45 with a dressing temp below 12 adds a gilet; sunny and 20°C adds the sun items
    expect(text).toContain('Outfit: Vest, Gilet, Shorts, Sun cream, Sunglasses');
    expect(text).toContain('2. Wed 4 Nov 2026, 18:30 · Ride · Too cold\nMedium · 30 km · 64 min · Runs cold');
    expect(text).toContain('Dressing temp: 7°C · learned before: −1.0°C');
    // Rain 60% during the ride adds the waterproof
    expect(text).toContain('Outfit: Long sleeve, Gilet, Waterproof jacket, Tights, Buff, Gloves, Sun cream, Sunglasses');
  });

  test('with no ratings yet, says so', async ({ page }) => {
    await fakePhone(page);
    await withProfile(page);
    await mockServices(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings' }).click();
    await sendButton(page).click();
    const text = (await page.evaluate(() => window.shared))[0].text;
    expect(text).toContain('Learned from ratings: running 0.0°C · cycling 0.0°C');
    expect(text.endsWith('\nNo ratings yet.')).toBe(true);
  });

  test('without a share sheet, copies the summary instead and says so', async ({ page }) => {
    await fakePhone(page, { share: 'missing' });
    await rateThenOpenSettings(page);
    await sendButton(page).click();
    await expect(page.locator('#send-status')).toHaveText('Copied. Paste it into a message or email.');
    const copied = await page.evaluate(() => window.copied);
    expect(copied).toHaveLength(1);
    expect(copied[0]).toContain('1. Mon 2 Nov 2026, 07:00 · Run · Too hot');
    await expect(page.locator('#send-text')).toBeHidden();
  });

  test('if sharing goes wrong, copies instead', async ({ page }) => {
    await fakePhone(page, { share: 'fails' });
    await rateThenOpenSettings(page);
    await sendButton(page).click();
    await expect(page.locator('#send-status')).toHaveText('Copied. Paste it into a message or email.');
    expect(await page.evaluate(() => window.copied)).toHaveLength(1);
  });

  test('closing the share sheet sends and copies nothing', async ({ page }) => {
    await fakePhone(page, { share: 'cancelled' });
    await rateThenOpenSettings(page);
    await sendButton(page).click();
    await expect(page.locator('#send-status')).toBeHidden();
    expect(await page.evaluate(() => window.copied)).toEqual([]);
  });

  test('if it can\'t be shared or copied, shows it to copy by hand, fitting the screen', async ({ page }) => {
    await fakePhone(page, { share: 'missing', copy: false });
    await rateThenOpenSettings(page);
    await sendButton(page).click();
    await expect(page.locator('#send-status')).toHaveText('Couldn\'t share or copy it, so here it is to copy by hand.');
    await expect(page.locator('#send-text')).toBeVisible();
    await expect(page.locator('#send-text')).toHaveValue(/1\. Mon 2 Nov 2026, 07:00 · Run · Too hot/);
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(page.viewportSize().width);
    // Leaving Settings and coming back starts afresh
    await page.getByRole('button', { name: 'Back to plan a session' }).click();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.locator('#send-text')).toBeHidden();
    await expect(page.locator('#send-status')).toBeHidden();
  });
});

test.describe('about this app', () => {
  test.use({ geolocation: LONDON, permissions: ['geolocation'] });

  async function openSettings(page) {
    await mockServices(page);
    await withProfile(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings' }).click();
    return page.getByRole('region', { name: 'About this app' });
  }

  test('Settings says what the app is, that it\'s a trial, and what happens to your data', async ({ page }) => {
    const about = await openSettings(page);
    await expect(about).toBeVisible();
    await expect(about).toContainText('what to wear for a run or bike ride, up to 5 days ahead');
    await expect(about).toContainText('It\'s a trial');
    await expect(about).toContainText('Your data stays on this phone');
    await expect(about).toContainText('nothing you enter is sent anywhere unless you tap Send my ratings');
    await expect(about).toContainText('Deleting the home-screen app, or clearing this website\'s data');
    await expect(about).toContainText('Open-Meteo');
    await expect(about).toContainText('your location');
    await expect(about).toContainText('tap Send my ratings above');
  });

  test('it comes after Your ratings, with the version still last', async ({ page }) => {
    await openSettings(page);
    const order = await page.evaluate(() => {
      const ids = ['settings-send-label', 'settings-about-label', 'app-version'];
      return ids.map((id) => [...document.querySelectorAll('#settings-screen *')].indexOf(document.getElementById(id)));
    });
    expect(order[0]).toBeLessThan(order[1]);
    expect(order[1]).toBeLessThan(order[2]);
  });

  test('it has no email address in it, as the code is public', async ({ page }) => {
    const about = await openSettings(page);
    await expect(about).not.toContainText('@');
  });

  test('it fits a narrow phone without scrolling sideways', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const about = await openSettings(page);
    await about.scrollIntoViewIfNeeded();
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(320);
  });
});

// C4: History, a diary of every session you've rated, newest first
test.describe('history', () => {
  test.use({ geolocation: LONDON, permissions: ['geolocation'], timezoneId: 'Europe/London' });

  const forecast = {
    start: { time: '07:00', temperature: 10, feelsLike: 8, windSpeed: 12, gusts: 25, rainChance: 10,
      cloudCover: 80, isDay: true, humidity: 82 },
    hours: [], worstGusts: 25, worstRainChance: 10,
  };

  // Saved by earlier releases: out of order, runs and rides, one from last year, one with no effort or rules of thumb
  const oldRatings = [
    { id: 'a', rating: 'perfect', activity: 'running', start: '2026-11-14T07:00', distance: 10, duration: 60,
      effort: 'easy', warmth: 'neutral', dressingTemp: 10, forecast, learnedBefore: 0, learnedAfter: 0,
      rules: { vest: 16, tshirt: 11, longSleeve: 6, shorts: 8, headband: 8, hat: 4, gloves: 7 } },
    { id: 'b', rating: 'cold', activity: 'cycling', start: '2026-11-17T18:30', distance: 30, duration: 72,
      effort: 'medium', warmth: 'neutral', dressingTemp: 7, forecast: { ...forecast, worstRainChance: 60 },
      learnedBefore: 0, learnedAfter: -0.5 },
    { id: 'c', rating: 'hot', activity: 'running', start: '2025-12-30T08:15', distance: 5, duration: 30,
      warmth: 'neutral', dressingTemp: 17, forecast, learnedBefore: 0, learnedAfter: 0.5 },
  ];

  async function withSaved(page, saved) {
    await page.addInitScript((saved) => {
      if (!localStorage.getItem('what-to-wear')) {
        localStorage.setItem('what-to-wear', JSON.stringify({ profile: { name: 'Bradley', warmth: 'neutral' }, ...saved }));
      }
    }, saved);
  }

  // Each diary entry's lines, e.g. ['Sat 14 Nov · 07:00', 'You ran 10 km easy', ...]
  async function entries(page) {
    return page.locator('#history-list li').evaluateAll((items) => items.map((li) =>
      [...li.children].map((p) => p.textContent)));
  }

  const historyLink = (page) => page.getByRole('button', { name: 'History' });

  test('the History link is on Plan a session, big enough to tap, and back returns', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-21T12:00:00Z') });
    await withProfile(page);
    await mockServices(page);
    await page.goto('/');
    const link = historyLink(page);
    const box = await link.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    await link.click();
    await expect(page.locator('#history-screen')).toBeVisible();
    await expect(page.locator('#plan-screen')).toBeHidden();
    await expect(page.locator('#logo')).toBeHidden();
    await expect(page.getByRole('heading', { name: 'History' })).toBeFocused();
    // Nothing rated yet
    await expect(page.locator('#history-empty')).toHaveText(
      'Nothing here yet. Once a session has finished, rate how the outfit felt and it will appear here.');
    await expect(page.locator('#history-list li')).toHaveCount(0);

    await page.getByRole('button', { name: 'Back to plan a session' }).click();
    await expect(page.locator('#plan-screen')).toBeVisible();
    await expect(page.locator('#history-screen')).toBeHidden();

    // The phone's back gesture does the same
    await link.click();
    await page.goBack();
    await expect(page.locator('#plan-screen')).toBeVisible();

    // Not on Your outfit or Settings
    await openOutfit(page);
    await expect(link).toBeHidden();
    await page.goBack();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(link).toBeHidden();
  });

  test('a session you rate shows up, written like a diary', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-14T09:00:00Z') });
    await withProfile(page);
    await mockServices(page);
    await page.goto('/');
    await openOutfit(page, { time: '07:00', distance: '10' });
    await page.getByRole('button', { name: 'Perfect' }).click();
    await page.goBack();
    await historyLink(page).click();
    await expect(page.locator('#history-empty')).toBeHidden();
    // Feels like 8.1 + 2 for 10 km = 10 → Long sleeve, Shorts
    expect(await entries(page)).toEqual([
      ['Sat 14 Nov · 07:00', 'You ran 10 km easy', 'Weather: 10°C, felt like 8°C · Cloudy · wind 12 km/h, gusts 25 · rain 10%', 'You wore: Long sleeve, Shorts', 'It felt: Perfect'],
    ]);
  });

  test('past runs and rides are listed newest first, and nothing saved changes', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-21T12:00:00Z') });
    await withSaved(page, { offsets: { running: 0.5, cycling: -0.5 }, ratings: oldRatings });
    await mockServices(page);
    await page.goto('/');
    const before = await page.evaluate(() => localStorage.getItem('what-to-wear'));
    await historyLink(page).click();
    expect(await entries(page)).toEqual([
      // Rain 60% during the ride adds the waterproof
      ['Tue 17 Nov · 18:30', 'You rode 30 km medium', 'Weather: 10°C, felt like 8°C · Cloudy · wind 12 km/h, gusts 25 · rain 60%',
        'You wore: Long sleeve, Gilet, Waterproof jacket, Tights, Buff, Gloves', 'It felt: Too cold'],
      ['Sat 14 Nov · 07:00', 'You ran 10 km easy', 'Weather: 10°C, felt like 8°C · Cloudy · wind 12 km/h, gusts 25 · rain 10%', 'You wore: Long sleeve, Shorts', 'It felt: Perfect'],
      // From last year, so the year is shown; saved without an effort
      ['Tue 30 Dec 2025 · 08:15', 'You ran 5 km', 'Weather: 10°C, felt like 8°C · Cloudy · wind 12 km/h, gusts 25 · rain 10%', 'You wore: Vest, Shorts', 'It felt: Too hot'],
    ]);
    const after = await page.evaluate(() => localStorage.getItem('what-to-wear'));
    expect(after).toBe(before);
    expect(JSON.parse(after).ratings).toEqual(oldRatings);
  });

  test('the weather leaves out anything an older save is missing, and has no line with no forecast', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-21T12:00:00Z') });
    const base = { rating: 'perfect', activity: 'running', distance: 5, duration: 30, effort: 'easy', dressingTemp: 10 };
    await withSaved(page, { ratings: [
      { ...base, id: 'p', start: '2026-11-20T07:00',
        forecast: { start: { feelsLike: -2.4, cloudCover: 10, isDay: false }, hours: [] } },
      { ...base, id: 'q', start: '2026-11-19T07:00' },
    ] });
    await mockServices(page);
    await page.goto('/');
    await historyLink(page).click();
    const [partial, none] = await entries(page);
    // Clear at night, with no temperature, wind or rain saved
    expect(partial[2]).toBe('Weather: Felt like −2°C · Clear');
    expect(none).toEqual(['Thu 19 Nov · 07:00', 'You ran 5 km easy', 'You wore: –', 'It felt: Perfect']);
  });

  test('C7: the sky goes by sunshine in History too, and older ratings by cloud cover', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-23T12:00:00Z') });
    const base = { rating: 'perfect', activity: 'running', distance: 5, duration: 30, effort: 'easy', dressingTemp: 20 };
    const start = { temperature: 23, feelsLike: 25, cloudCover: 60, isDay: true };
    await withSaved(page, { ratings: [
      // Saved since C7, with the hour's sunshine: Sunny despite 60% cloud
      { ...base, id: 'c7', start: '2026-11-22T07:20', forecast: { start: { ...start, sunshine: 3600 }, hours: [] } },
      // Saved since C7, but only 20 minutes of sunshine: Cloudy, even at 10% cloud
      { ...base, id: 'dull', start: '2026-11-21T07:20', forecast: { start: { ...start, cloudCover: 10, sunshine: 1200 }, hours: [] } },
      // Saved before C7, with no sunshine kept: by cloud cover, as it was
      { ...base, id: 'old', start: '2026-11-20T07:20', forecast: { start, hours: [] } },
    ] });
    await mockServices(page);
    await page.goto('/');
    await historyLink(page).click();
    const weather = (await entries(page)).map((entry) => entry[2]);
    expect(weather).toEqual([
      'Weather: 23°C, felt like 25°C · Sunny',
      'Weather: 23°C, felt like 25°C · Cloudy',
      'Weather: 23°C, felt like 25°C · Cloudy',
    ]);
  });

  test('a saved rating it can\'t read is left out, and the rest still show', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-21T12:00:00Z') });
    await withSaved(page, { ratings: [null, { id: 'x', rating: 'perfect' }, oldRatings[0]] });
    await mockServices(page);
    await page.goto('/');
    await historyLink(page).click();
    expect(await entries(page)).toEqual([
      ['Sat 14 Nov · 07:00', 'You ran 10 km easy', 'Weather: 10°C, felt like 8°C · Cloudy · wind 12 km/h, gusts 25 · rain 10%', 'You wore: Long sleeve, Shorts', 'It felt: Perfect'],
    ]);
  });

  test('a newer release never takes away the history you are reading', async ({ page }) => {
    await withSaved(page, { ratings: oldRatings });
    await mockServices(page);
    await page.goto('/');
    await historyLink(page).click();
    const checks = [];
    await page.route('**/index.html?check=*', (route) => {
      checks.push(route.request().url());
      return route.abort();
    });
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(500);
    expect(checks.length).toBe(0);
    await expect(page.locator('#history-screen')).toBeVisible();
  });

  test('fits a narrow phone without scrolling sideways', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await withSaved(page, { ratings: oldRatings });
    await mockServices(page);
    await page.goto('/');
    // The title and the link fit side by side on Plan a session
    let scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(320);
    await historyLink(page).click();
    scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(320);
  });
});

test.describe('releases', () => {
  test.use({ geolocation: LONDON, permissions: ['geolocation'], timezoneId: 'Europe/London' });

  // The version written at the top of index.html, e.g. "2026.11.06.1"
  async function appVersion(page) {
    return page.locator('meta[name="app-version"]').getAttribute('content');
  }

  test('every script and stylesheet of ours carries the version, so a new release loads fresh files', async ({ page }) => {
    await mockServices(page);
    await withProfile(page);
    await page.goto('/');
    const version = await appVersion(page);
    expect(version).toMatch(/^\d{4}\.\d{2}\.\d{2}\.\d+$/);

    // Our own files only: the Google font comes from elsewhere
    const links = await page.evaluate(() => [
      ...[...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src')),
      ...[...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => l.getAttribute('href')),
    ].filter((link) => !/^https?:/.test(link)));
    expect(links.length).toBeGreaterThanOrEqual(3);
    for (const link of links) expect(link).toMatch(new RegExp(`\\?v=${version.replace(/\./g, '\\.')}$`));
  });

  test('Settings shows the version at the bottom', async ({ page }) => {
    await mockServices(page);
    await withProfile(page);
    await page.goto('/');
    const version = await appVersion(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    const label = page.locator('#app-version');
    await expect(label).toHaveText(`Version ${version}`);
    await expect(label).toBeVisible();
    // It's the last thing on the Settings screen
    const isLast = await label.evaluate((p) => p === p.parentElement.lastElementChild);
    expect(isLast).toBe(true);
  });

  // Pretends the website has a newer release than the one on the phone: the app's
  // "which version is live?" question gets an index.html with this version in it
  async function liveVersion(page, version) {
    const checks = [];
    await page.route('**/index.html?check=*', async (route) => {
      checks.push(route.request().url());
      const response = await route.fetch();
      const html = (await response.text())
        .replace(/<meta name="app-version" content="[^"]+">/, `<meta name="app-version" content="${version}">`);
      return route.fulfill({ response, body: html });
    });
    return checks;
  }

  test('opening the app loads a newer release straight away', async ({ page }) => {
    await mockServices(page);
    await withProfile(page);
    const checks = await liveVersion(page, '2099.01.01.1');
    // The phone opens the new address, which makes it fetch fresh files
    const update = page.waitForRequest((request) => request.url().includes('?v=2099.01.01.1'));
    await page.goto('/');
    await update;
    expect(checks.length).toBeGreaterThanOrEqual(1);
    // After the update the address is plain again, and you're on Plan a session
    await expect(page.getByText('Hello Bradley!')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test('if the website still serves the old release, the app only tries once and carries on', async ({ page }) => {
    await mockServices(page);
    await withProfile(page);
    await liveVersion(page, '2099.01.01.1');
    const pages = [];
    page.on('request', (request) => {
      if (request.resourceType() === 'document') pages.push(request.url());
    });
    await page.goto('/');
    await expect(page.getByText('Hello Bradley!')).toBeVisible();
    // Give it time to (wrongly) try again
    await page.waitForTimeout(1000);
    expect(pages.length).toBe(2);
    // Coming back to the app doesn't try again either
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(500);
    expect(pages.length).toBe(2);
    await expect(page.getByText('Hello Bradley!')).toBeVisible();
  });

  test('no update when the live version is the same, or the check fails', async ({ page }) => {
    await mockServices(page);
    await withProfile(page);
    const pages = [];
    page.on('request', (request) => {
      if (request.resourceType() === 'document') pages.push(request.url());
    });
    const checked = page.waitForRequest((request) => request.url().includes('index.html?check='));
    await page.goto('/');
    await checked;
    await page.waitForTimeout(500);
    expect(pages.length).toBe(1);

    // No signal for the check: nothing happens
    await page.route('**/index.html?check=*', (route) => route.abort());
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(500);
    expect(pages.length).toBe(1);
    await expect(page.getByText('Hello Bradley!')).toBeVisible();
  });

  test('a newer release never takes away the outfit you are looking at', async ({ page }) => {
    await mockServices(page);
    await withProfile(page);
    await page.goto('/');
    await fillSession(page);
    await page.getByRole('button', { name: 'What should I wear?' }).click();
    await expect(page.locator('#outfit-screen')).toBeVisible();

    const checks = await liveVersion(page, '2099.01.01.1');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(500);
    expect(checks.length).toBe(0);
    await expect(page.locator('#outfit-screen')).toBeVisible();
  });

  test('a new release keeps everything saved on the phone', async ({ page }) => {
    // Saved by an older release
    await page.addInitScript(() => {
      if (!localStorage.getItem('what-to-wear')) {
        localStorage.setItem('what-to-wear', JSON.stringify({
          profile: { name: 'Bradley', warmth: 'cold' }, offsets: { running: 1.5, cycling: -0.5 },
        }));
      }
    });
    await mockServices(page);
    await page.goto('/');
    await expect(page.getByText('Hello Bradley!')).toBeVisible();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('what-to-wear')));
    expect(saved.profile).toEqual({ name: 'Bradley', warmth: 'cold' });
    expect(saved.offsets).toEqual({ running: 1.5, cycling: -0.5 });
    // Saved before "Your usual pace" existed, so it starts at 6:00 /km and 25 km/h
    await expect(page.getByRole('spinbutton', { name: 'Duration' })).toHaveValue('30');
    await expect(page.locator('#duration-hint')).toHaveText('Estimated from your usual pace of 6:00/km. Change it if you like.');
  });
});
