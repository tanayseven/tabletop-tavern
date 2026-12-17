<!--
  The privacy policy's text: one source for both the website's /privacy/ page
  and the app's own Privacy screen, so the two can never disagree.

  When anything here changes, change EFFECTIVE in ./policy.ts too, and keep it
  true: it describes what the code does (what is stored on the device, what
  online play sends where), so a change to either side means reading both.
-->
<script lang="ts">
  import { CONTACT_EMAIL, EFFECTIVE } from './policy'
</script>

<article class="policy">
  <p class="effective">Effective {EFFECTIVE}</p>

  <p>
    Tabletop Tavern is a collection of classic tabletop games made by Tanay
    PrabhuDesai (“we”, “us”). This policy explains what information the games
    use, where it goes, and the choices you have. It covers every version of
    Tabletop Tavern: the website at tabletoptavern.tanay.tech and the game
    played there, the Android app on Google Play, the desktop apps for Windows,
    macOS and Linux, and the copies published on itch.io and GitHub.
  </p>

  <h2>In short</h2>
  <ul>
    <li>
      There are no accounts, no advertising, no analytics and no tracking.
    </li>
    <li>We don’t collect, sell, rent or share personal information.</li>
    <li>
      Your settings stay on your device. Nothing about you or your games is sent
      to us.
    </li>
    <li>
      Only if you choose to play online do other devices see anything, and then
      only what that needs: see “Online play” below.
    </li>
  </ul>

  <h2>Information kept on your device</h2>
  <p>
    The games remember a few things on the device you play on, in your browser’s
    or the app’s own storage. None of it is sent to us.
  </p>
  <ul>
    <li>Your choice of light or dark theme.</li>
    <li>Whether you have already seen the opening screen.</li>
    <li>
      The name you last typed for online play, so you don’t have to type it
      again.
    </li>
    <li>
      While you are in an online room, a random code that lets you return to
      your seat if your connection drops. It is forgotten when you close the tab
      or the app.
    </li>
  </ul>
  <p>
    Games in progress are kept only in memory and are gone when you close them.
    You can remove everything above at any time by clearing the site’s data in
    your browser, clearing the app’s storage in your device’s settings, or
    uninstalling the app.
  </p>

  <h2>Online play</h2>
  <p>
    Playing online is optional; every game can be played on one device without
    it. When you host or join an online room, your device connects directly to
    the other players’ devices. The host’s device runs the game for everyone.
  </p>
  <ul>
    <li>
      <strong>Other players in the room</strong> see the name you choose and the moves
      you make. As with any direct connection between devices, the devices you connect
      to also learn your device’s network (IP) address. Only play with people you
      are happy to share that with.
    </li>
    <li>
      <strong>Our connection server</strong> (tavern-signal.tanay.tech, hosted in
      Canada) introduces devices to each other. It passes on the technical details
      needed to set up a connection, which include network addresses, and holds a
      room only in memory for as long as it is open. It does not record IP addresses,
      names or anything that happens in a game; its logs note only that a room code
      was opened or closed.
    </li>
    <li>
      <strong>Invite links and reply codes</strong>, used when the connection
      server can’t be reached, contain the same connection details, including
      network addresses. They travel through whatever messaging app you send
      them with, under that app’s own privacy policy. Share them only with the
      person you are inviting.
    </li>
    <li>
      <strong>Google’s public STUN server</strong> (stun.l.google.com) tells
      your device its public network address, so that devices in different homes
      can reach each other. Google receives your IP address to do this, under
      <a href="https://policies.google.com/privacy">Google’s privacy policy</a>.
    </li>
  </ul>
  <p>
    Connections between players are encrypted, and the connection server is
    reached only over encrypted connections.
  </p>

  <h2>The website</h2>
  <p>
    The website is served by Amazon Web Services. Like any web host, it
    processes your IP address and the details of each request in order to
    deliver the page. We have not turned on access logs, and the website sets no
    cookies.
  </p>

  <h2>App stores and download sites</h2>
  <p>
    When you download Tabletop Tavern from Google Play, itch.io or GitHub, that
    service handles the download under its own privacy policy. Google Play gives
    us only aggregated, anonymous statistics, such as the number of installs and
    reports of crashes from people who have agreed to share them with
    developers. We cannot identify you from them.
  </p>

  <h2>Permissions</h2>
  <p>
    The Android app asks for internet access only, which it uses for online
    play. It does not ask for your location, contacts, camera, microphone,
    photos or files.
  </p>

  <h2>Cookies and tracking</h2>
  <p>
    Tabletop Tavern uses no cookies, advertising identifiers, analytics,
    tracking pixels or third-party software development kits that collect data.
  </p>

  <h2>Children</h2>
  <p>
    The games are suitable for all ages. We do not knowingly collect personal
    information from anyone, including children. In online play the only
    personal detail involved is the name a player types, which other players in
    the room see. We suggest children use a nickname rather than their real
    name, and that a parent helps them decide who to play with.
  </p>

  <h2>How long information is kept</h2>
  <p>
    Information on your device stays until you clear it, as described above. The
    connection server forgets a room as soon as it closes. We hold no other
    information about you, so there is nothing for us to keep or delete.
  </p>

  <h2>Your rights</h2>
  <p>
    Depending on where you live, laws such as the EU and UK General Data
    Protection Regulation and the California Consumer Privacy Act give you
    rights to know what personal information is held about you, to have it
    corrected or deleted, to object to its use, and to complain to a data
    protection authority. Because we keep no personal information about you, we
    will usually have nothing to provide, but you can always ask us, and we will
    answer within one month. We use the network details involved in online play
    only to connect you to the people you choose to play with, and only while
    you do.
  </p>

  <h2>Changes to this policy</h2>
  <p>
    If the games start to use information differently, we will update this page
    and the date at the top before the change takes effect, and mention it in
    the release notes.
  </p>

  <h2>Contact</h2>
  <p>
    Questions or requests about privacy:
    <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
  </p>
</article>

<style>
  .policy {
    max-width: 70ch;
    margin: 0 auto;
    line-height: 1.6;
    color: var(--text);
  }

  .effective {
    color: var(--text-muted);
  }

  h2 {
    margin: 2rem 0 0.5rem;
    font-size: 1.25rem;
  }

  ul {
    padding-left: 1.25rem;
  }

  li + li {
    margin-top: 0.5rem;
  }

  a {
    color: var(--text);
  }

  a:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
</style>
