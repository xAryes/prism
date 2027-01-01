// Prism uses the WebSocket that Node has of its own since version 22. With an older one it would start and stay empty: it says so and stops.
if (+process.versions.node.split('.')[0] < 22) {
  console.error(
    `Prism needs Node 22 or newer. This terminal has ${process.versions.node}. Install Node from https://nodejs.org, reopen the terminal and check with node -v.`,
  );
  process.exit(1);
}
