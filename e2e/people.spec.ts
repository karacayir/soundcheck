import { backend, signedIn, signIn } from './backend'
import { expect, test, type Page } from './fixtures'

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true })
const skip = (page: Page) => page.getByRole('button', { name: 'Skip', exact: true })

test.describe('the welcome', () => {
  test('an invite from a person ends in a profile, and in what they came for', async ({ page, context }) => {
    const db = await backend(context, { joined: false, invited: true })
    db.invited = false
    await page.goto('/join#secret')
    await expect(heading(page)).toHaveText('Doğa wants you here.')
    await signIn(page)
    await expect(heading(page)).toHaveText('What do people call you?')
    expect(db.calls.map((c) => c.name)).toContain('accept_personal_invite')

    // Enter goes to the last name first, and then on.
    await page.getByLabel('First name').fill('Deniz')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Aksoy')
    await page.keyboard.press('Enter')

    await expect(heading(page)).toHaveText('What do you play, Deniz?')
    await expect(next(page)).toBeDisabled()
    // By another name, and in another language.
    await page.getByLabel('Look for an instrument').fill('keman')
    await page.getByRole('button', { name: 'Violin' }).click()
    await page.getByLabel('Look for an instrument').fill('')
    await page.getByRole('button', { name: 'Vocals' }).click()
    await next(page).click()

    await expect(heading(page)).toHaveText('Which one is you?')
    await page.getByRole('radio', { name: 'Vocals' }).click()
    await next(page).click()

    // Not showing a face is an answer too.
    await page.getByRole('button', { name: 'Go by the microphone' }).click()

    // Their name is a good guess, and free. What somebody has cannot be taken.
    await expect(heading(page)).toHaveText('Pick a username.')
    const username = page.getByLabel('Username')
    await expect(username).toHaveValue('deniz-aksoy')
    await expect(page.getByText('Free.')).toBeVisible()
    await username.fill('Doğa Şimşek')
    await expect(username).toHaveValue('doga-simsek')
    await expect(page.getByText('/doga-simsek is taken.')).toBeVisible()
    await expect(next(page)).toBeDisabled()
    await page.getByRole('button', { name: '/deniz-vocals' }).click()
    await expect(username).toHaveValue('deniz-vocals')
    await next(page).click()

    // Part of a city finds the city, and that is all that is said.
    await expect(heading(page)).toHaveText('Where do you play?')
    await page.getByLabel('Your city').fill('kadikoy')
    await expect(page.getByRole('option').first()).toContainText('Istanbul, TR')
    await expect(page.getByRole('option').first()).toContainText('Kadıköy')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Istanbul, TR')).toBeVisible()
    await page.keyboard.press('Enter')

    await page.getByRole('button', { name: 'Soul' }).click()
    await next(page).click()

    const birthday = page.getByLabel(/Date of birth/)
    await birthday.pressSequentially('05172020')
    await expect(page.getByRole('alert')).toHaveText('You have to be at least 13 to use Soundcheck.')
    await expect(next(page)).toBeDisabled()
    for (let i = 0; i < 4; i++) await birthday.press('Backspace')
    await birthday.pressSequentially('1990')
    await expect(page.getByText('17 May 1990.', { exact: false })).toBeVisible()
    await next(page).click()

    await page.getByRole('checkbox', { name: /Chords and lyrics/ }).click()
    await next(page).click()
    await expect(heading(page)).toHaveText('This is you.')
    await expect(page.getByText('Istanbul, TR · /deniz-vocals')).toBeVisible()
    await page.getByRole('radio', { name: /Private/ }).click()
    await page.getByRole('button', { name: 'Come in' }).click()

    // They came for the chords, so the first song is waiting to be named.
    await expect(page.getByRole('dialog', { name: 'Add a song' })).toBeVisible()
    await expect(page).toHaveURL(/\/deniz-vocals$/)
    expect(db.calls.find((c) => c.name === 'create_profile')?.args).toEqual({
      first_name: 'Deniz', last_name: 'Aksoy', instruments: ['vocals', 'violin'], genres: ['soul'],
      born_on: '1990-05-17', reasons: ['chords'], visibility: 'private',
      address: 'deniz-vocals', city: 'Istanbul', country: 'TR',
    })
  })

  test('it can be left and taken up again, and the phone’s own back goes one question back', async ({ page, context }) => {
    await backend(context, { joined: true })
    await signedIn(context)
    await page.goto('/welcome')
    // The band knows what they are called.
    await expect(page.getByLabel('First name')).toHaveValue('Selçuk')
    await next(page).click()
    await page.getByRole('button', { name: 'Drums' }).click()
    await next(page).click()
    await expect(heading(page)).toHaveText('Show your face?')
    await page.goBack()
    await expect(heading(page)).toHaveText('What do you play, Selçuk?')
    await page.reload()
    await expect(page.getByRole('button', { name: /Drums/ })).toHaveAttribute('aria-pressed', 'true')

    await next(page).click()
    await page.getByRole('button', { name: 'Go by the drums' }).click()
    await next(page).click()
    for (let i = 0; i < 4; i++) await skip(page).click()
    await page.getByRole('button', { name: 'Come in' }).click()
    await expect(page).toHaveURL(/\/funky-monkey$/)
  })

  test('a photo is cut on the phone, and goes ahead while they answer the rest', async ({ page, context }) => {
    const db = await backend(context, { joined: true })
    await signedIn(context)
    await page.goto('/welcome')
    await next(page).click()
    await page.getByRole('button', { name: 'Keys' }).click()
    await next(page).click()
    await page.getByLabel('Choose a photo').setInputFiles('public/icon-512.png')
    const picture = page.getByRole('img', { name: /Your photo/ })
    await expect(picture).toBeVisible()
    await page.getByLabel('Zoom').fill('2')
    await next(page).click()
    await expect(heading(page)).toHaveText('Pick a username.')
    await next(page).click()
    for (let i = 0; i < 4; i++) await skip(page).click()
    await page.getByRole('button', { name: 'Come in' }).click()
    await expect(heading(page)).toHaveText('Funky Monkey')
    // A large and a small one, in the folder of whoever sent them.
    expect(db.photos).toHaveLength(2)
    expect(db.calls.find((c) => c.name === 'create_profile')?.args['photo']).toMatch(/^user-1\/[0-9a-f-]{36}\.(webp|jpg)$/)
  })

  test('signing in again on the way still leads to where they were going', async ({ page, context }) => {
    await backend(context, { joined: true })
    await page.goto('/welcome?next=/funky-monkey')
    await expect(heading(page)).toHaveText('Sign in')
    await signIn(page)
    await expect(heading(page)).toHaveText('What do people call you?')
    expect(new URL(page.url()).searchParams.get('next')).toBe('/funky-monkey')
  })

  test('nobody comes in without an invite', async ({ page, context }) => {
    await backend(context, { joined: false, invited: false })
    await page.goto('/account')
    await page.getByLabel('Email').fill('stranger@example.test')
    await page.getByRole('button', { name: 'Send code' }).click()
    await expect(page.getByRole('alert')).toContainText('invite only')

    // A guest of a show has an account, and still no way past the door.
    await page.getByLabel('Email').fill('')
    await signIn(page)
    await page.getByRole('link', { name: 'Make your profile' }).first().click()
    await expect(heading(page)).toHaveText('By invitation.')
    await page.goto('/discover')
    await expect(heading(page)).toHaveText('By invitation.')
  })
})

test.describe('discover', () => {
  test.beforeEach(async ({ context }) => {
    await backend(context, { joined: true, profile: true })
    await signedIn(context)
  })

  test('has bands, events and people, and is where a member starts', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/discover$/)
    await expect(page.getByRole('link', { name: /Funky Monkey You play in it/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /The Gig/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /Elif Kaya/ })).toBeVisible()
    await page.getByRole('link', { name: /Night Bus/ }).click()
    await expect(heading(page)).toHaveText('Night Bus')
  })

  test('finds a drummer, and still has them on the way back', async ({ page }) => {
    await page.goto('/discover')
    await page.getByRole('group', { name: 'Who plays' }).getByRole('button', { name: 'Drums' }).click()
    await expect(heading(page)).toHaveText('Find a drummer')
    await expect(page.getByRole('link', { name: /Elif Kaya/ })).toHaveCount(0)
    await page.getByRole('link', { name: /Doğa Şimşek/ }).click()
    await expect(heading(page)).toHaveText('Doğa Şimşek')
    await page.goBack()
    await expect(heading(page)).toHaveText('Find a drummer')
  })

  test('is found without the accents, and is there without a connection', async ({ page, context }) => {
    await page.goto('/discover')
    await page.getByRole('searchbox').fill('Simsek')
    await expect(page.getByRole('link', { name: /Elif Kaya/ })).toHaveCount(0)
    await expect(page.getByRole('link', { name: /Doğa Şimşek/ })).toBeVisible()

    await context.unrouteAll()
    await context.route(/\.supabase\.co\//, (route) => route.abort())
    await page.goto('/discover')
    await expect(page.getByRole('link', { name: /Elif Kaya/ })).toBeVisible()
  })
})

test.describe('people and bands', () => {
  test('following shows at once, and is taken back when it does not arrive', async ({ page, context }) => {
    const db = await backend(context, { joined: false, profile: true })
    await signedIn(context)
    await page.goto('/doga-simsek')
    const button = page.getByRole('button', { name: 'Follow Doğa Şimşek' })
    await button.click()
    await expect(button).toHaveText('Following')
    await expect(page.getByRole('button', { name: '3 followers' })).toBeVisible()
    await expect.poll(() => db.tables['profile_follows']).toMatchObject([{ follower: 'user-1', followed: 'user-2' }])

    await context.route(/profile_follows/, (route) => route.abort())
    await button.click()
    await expect(button).toHaveText('Following')
    await expect(page.getByRole('button', { name: '3 followers' })).toBeVisible()
  })

  test('the parts of a band have addresses, and back leaves the band', async ({ page, context }) => {
    await backend(context, { joined: true, profile: true })
    await signedIn(context)
    await page.goto('/discover')
    await page.getByRole('link', { name: /Funky Monkey You play in it/ }).click()
    await expect(page.getByRole('tab', { name: /Songs/ })).toHaveAttribute('aria-selected', 'true')
    await page.getByRole('tab', { name: /Members/ }).click()
    await expect(page).toHaveURL(/\?tab=members$/)
    const members = page.getByRole('list', { name: 'Members' })
    await expect(members.getByText('Selçuk')).toBeVisible()
    // Whoever has a profile can be visited.
    await expect(members.getByRole('link', { name: /Mısra/ })).toHaveAttribute('href', '/doga-simsek')
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('tab', { name: /Setlists/ })).toBeFocused()
    await page.goBack()
    await expect(page).toHaveURL(/\/discover$/)
  })

  test('a song of the band becomes one of their own, with its words', async ({ page, context }) => {
    const db = await backend(context, { joined: true, profile: true })
    await signedIn(context)
    await page.goto('/funky-monkey')
    await page.getByRole('button', { name: 'Add First Song to your songs' }).click()
    await expect(page.getByRole('button', { name: 'First Song is one of your songs' })).toBeVisible()
    await expect.poll(() => db.tables['song_lyrics']!.filter((row) => row['band_id'] === 'book-1')).toHaveLength(1)

    await page.goto('/selcuk-demir')
    await page.getByRole('link', { name: /First Song/ }).click()
    await expect(page).toHaveURL(/\/selcuk-demir\/\d{7}$/)
    await expect(heading(page)).toHaveText('First Song')
    await expect(page.getByRole('button', { name: 'Edit song' })).toBeVisible()
    await page.getByRole('link', { name: 'Your songs' }).click()
    await expect(heading(page)).toHaveText('Selçuk Demir')
  })

  test('a new band starts with whoever makes it, and shows who is missing', async ({ page, context }) => {
    const db = await backend(context, { joined: false, profile: true })
    await signedIn(context)
    await page.goto('/selcuk-demir')
    await page.getByRole('button', { name: 'New band' }).click()
    const sheet = page.getByRole('dialog', { name: 'New band' })
    await sheet.getByLabel('What are you called?').fill('The Late Ones')
    await expect(sheet.getByRole('button', { name: 'Keys' })).toHaveAttribute('aria-pressed', 'true')
    await sheet.getByRole('button', { name: 'Make the band' }).click()

    await expect(heading(page)).toHaveText('The Late Ones')
    await page.getByRole('button', { name: 'Add somebody for Drums' }).click()
    const adding = page.getByRole('dialog', { name: 'Add a member' })
    await adding.getByLabel('First name').fill('Doğa')
    await expect(adding.getByRole('button', { name: 'Drums' })).toHaveAttribute('aria-pressed', 'true')
    await adding.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByRole('list', { name: 'Members' }).getByText('Doğa')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add somebody for Drums' })).toHaveCount(0)
    expect(db.tables['member_roles']!.at(-1)).toMatchObject({ band_id: 'band-3', position: 0 })
  })

  test('what somebody is typing stays when their account is read again', async ({ page, context }) => {
    const db = await backend(context, { joined: true, profile: true })
    const me = db.tables['profiles']!.find((p) => p['user_id'] === 'user-1')!
    Object.assign(me, { city: 'Izmir', country: 'TR' })
    await signedIn(context)
    await page.goto('/selcuk-demir')
    await page.getByRole('button', { name: 'New band' }).click()
    const sheet = page.getByRole('dialog', { name: 'New band' })
    await sheet.getByLabel('What are you called?').fill('Fogbound')
    await sheet.getByRole('button', { name: 'Drums' }).click()
    await expect(sheet.getByRole('button', { name: 'Izmir, TR' })).toBeVisible()

    // The wifi comes back. That it was read again shows in the city that is offered.
    me['city'] = 'Ankara'
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await expect(sheet.getByRole('button', { name: 'Ankara, TR' })).toBeVisible()
    await expect(sheet.getByLabel('What are you called?')).toHaveValue('Fogbound')
    await expect(sheet.getByRole('button', { name: 'Drums' })).toHaveAttribute('aria-pressed', 'true')
  })

  test('what somebody is typing stays when the band changes meanwhile', async ({ page, context }) => {
    const db = await backend(context, { joined: true, profile: true })
    await signedIn(context)
    await page.goto('/funky-monkey/gig')
    await page.getByRole('button', { name: 'Edit event' }).click()
    const sheet = page.getByRole('dialog', { name: 'Edit event' })
    await sheet.getByLabel('Venue').fill('The Harbour')

    // Somebody else changes a song, and this phone hears of it more than a minute later.
    db.tables['songs']![1]!['title'] = 'Another Song'
    await page.evaluate(() => {
      const now = Date.now
      Date.now = () => now() + 61_000
      dispatchEvent(new Event('online'))
    })
    await expect(page.locator('[data-song] h3').nth(1)).toHaveText('Another Song')
    await expect(sheet.getByLabel('Venue')).toHaveValue('The Harbour')
    await sheet.getByRole('button', { name: 'Save' }).click()
    await expect.poll(() => db.tables['events']![0]!['venue']).toBe('The Harbour')
  })

  test('a photo of the band is there to see before anybody zooms', async ({ page, context }) => {
    const db = await backend(context, { joined: true, profile: true, owner: true })
    await signedIn(context)
    await page.goto('/funky-monkey')
    await page.getByRole('button', { name: 'Edit band' }).click()
    await page.getByLabel('Photo of the band').setInputFiles('public/icon-512.png')
    const drawn = () =>
      page.getByRole('img', { name: /Your photo/ }).evaluate((canvas: HTMLCanvasElement) =>
        canvas.width ? canvas.getContext('2d')!.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data[3] : 0,
      )
    await expect.poll(drawn).toBe(255)
    await page.getByRole('button', { name: 'Use this photo' }).click()
    await expect(page.getByRole('dialog', { name: 'Move and zoom' })).toBeHidden()
    expect(db.photos).toHaveLength(2)
  })

  test('an event gets a page and an empty setlist', async ({ page, context }) => {
    const db = await backend(context, { joined: true, profile: true })
    await signedIn(context)
    await page.goto('/funky-monkey?tab=events')
    await page.getByRole('button', { name: 'New event' }).click()
    const sheet = page.getByRole('dialog', { name: 'New event' })
    // Not at the address where all the songs are.
    await sheet.getByLabel('Title').fill('Songs')
    await sheet.getByRole('button', { name: 'Make the event' }).click()
    await expect(page).toHaveURL(/\/funky-monkey\/\d{7}$/)
    await expect(heading(page)).toHaveText('Songs')
    expect(db.tables['events']!.at(-1)).toMatchObject({ slug: 'songs-2', setlist_id: db.tables['setlists']!.at(-1)!['id'] })
  })

  test('what is changed in the settings saves itself, and shows everywhere', async ({ page, context }) => {
    const db = await backend(context, { joined: true, profile: true })
    await signedIn(context)
    await page.goto('/account')
    await page.getByLabel('First name').fill('Selçuk Can')
    await page.getByRole('radio', { name: /Private/ }).click()
    await page.getByRole('radio', { name: 'Vocals' }).click()
    await expect(page.getByText('Saved', { exact: true })).toBeVisible()
    expect(db.tables['profiles']!.find((p) => p['user_id'] === 'user-1')).toMatchObject({ first_name: 'Selçuk Can', visibility: 'private', instruments: ['vocals', 'keys'] })
    await page.getByRole('link', { name: 'Your profile' }).click()
    await expect(heading(page)).toHaveText('Selçuk Can Demir')
    await expect(page.getByText('private')).toBeVisible()
  })
})

test.describe('the menu', () => {
  test.beforeEach(async ({ context, page }) => {
    await backend(context, { joined: true, profile: true })
    await signedIn(context)
    await page.goto('/discover')
  })
  const menu = (page: Page) => page.getByRole('menu', { name: 'Menu' })

  test('is one movement: press, slide, let go', async ({ page }) => {
    const button = (await page.getByRole('button', { name: 'Menu' }).boundingBox())!
    await page.mouse.move(button.x + 20, button.y + 20)
    await page.mouse.down()
    // There before the finger is up again.
    await expect(menu(page)).toBeVisible()
    const line = (await page.getByRole('menuitem', { name: 'Funky Monkey' }).boundingBox())!
    await page.mouse.move(line.x + 60, line.y + 20, { steps: 4 })
    await page.mouse.up()
    await expect(heading(page)).toHaveText('Funky Monkey')
    await expect(menu(page)).toHaveCount(0)
  })

  test('works with taps and with keys, and closes on anything else', async ({ page }) => {
    await page.getByRole('button', { name: 'Menu' }).tap()
    await expect(menu(page)).toBeVisible()
    await page.getByRole('heading', { name: 'Musicians' }).tap()
    await expect(menu(page)).toHaveCount(0)

    await page.getByRole('button', { name: 'Menu' }).focus()
    await page.keyboard.press('Enter')
    await expect(menu(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await page.keyboard.press('Enter')
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await expect(heading(page)).toHaveText('Settings')
  })

  test('makes an invite for one person', async ({ page }) => {
    await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('menuitem', { name: 'Invite somebody' }).click()
    await page.getByRole('button', { name: 'Make a link' }).click()
    await expect(page.getByText(/\/join#secret-2$/)).toBeVisible()
  })
})
