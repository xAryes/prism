// Firms whose accounts on Hyperliquid have a public name: market makers and funds. A name is what others say of an address, never a word of the firm itself: every place that prints
// one says so. Sources, read on 1 January 2027: the community directory cryexc.josedonato.com/hl-addresses; for those marked 2, Arkham or Nansen as quoted by the press too; for
// those marked 1, the name the account gave itself on Hyperliquid's leaderboard. No private person is in this list: a wallet of a person stays an address.
const LIST = {
  'a16z crypto': [
    0,
    '0x72b23aebbd4abfc1cea755686710e74c93696fae',
    '0xeebe909cffbdef9983d805ea5c33b747b3ea533a',
    '0x8261e9f17c81a5bd96f0008bfb3eed7574dea302',
    '0x556d2bbd04cc98c6eb9b626c9d829dd5fec5605e',
    '0x980a88234fd755cc40a2edc2ab2bf41ffc33a16a',
    '0x3996bc88bb4ad176eef721b95810d342096feddf',
    '0xa5522864adf82b3fb853a6c12fca12515a8c121e',
    '0x15e4896b2a04a00767d10a9284e577aaf169bfbe',
    '0x011a1a6a9897295e1bce760aa70d24470d215809',
    '0x65356f43684e4a9115df95cc92e9c487a8349c51',
    '0xd1aebbd4d53fc248a8413c9e6202ebacad6db709',
  ],
  'Abraxas Capital': [2, '0xb83de012dba672c76a7dbbbf3e459cb59d7d6e36', '0x5b5d51203a0f9079f8aeb098a6523a13f298c060'],
  'Anchorage Digital': [0, '0xeee9f9f3317945d4e96512ac026abb5c43e94be9'],
  Auros: [1, '0x023a3d058020fb76cca98f01b3c48c8938a22355'],
  B2C2: [0, '0x9657aa2cd45f2cfe77bef47f026bd835edcd165c'],
  Cumberland: [0, '0xfc667adba8d4837586078f4fdcdc29804337ca06'],
  'D2 Finance': [0, '0x0c684f333a7e120bce61383da670bbb0157e82d0'],
  'DV Chain': [0, '0x17c3c8fdbcb7d1b240ce08965e09b1fc91cba868'],
  Fasanara: [2, '0x7fdafde5cfb5465924316eced2d3715494c517d1'],
  'Flow Traders': [
    0,
    '0x6355f7cf36b24044cd5b089a845113327d0ee58e',
    '0x0c4926daf1250b8da7b9fc339f304d923b94d346',
    '0xbb167e5a72c7a83e67ae68987bb787bf884c88e6',
    '0xa0acf83f7ef684a75533a6635fb6d6075320625b',
    '0x303729b53e97d3f43a1bd13e7f4c6bf77ae41e83',
  ],
  Flowdesk: [0, '0xb4caaff781251594911cc76aec61cef46ba00894'],
  'Galaxy Digital': [
    0,
    '0x62bc1fe6009388219dd84f9dca37930f6fb6fa22',
    '0xcac19662ec88d23fa1c81ac0e8570b0cf2ff26b3',
    '0xffbd3e51ae0e2c4407434e157965c064f2a11628',
    '0x16f6d15381bee4a25b25f0d1c4161b78f7f21fde',
  ],
  Hyperithm: [0, '0x9d32884370875f2960d5cc4b95be26687d69aff5', '0x5b209abde4f77c3ea0fe61b04b1430bec72c1296'],
  Jump: [0, '0xc3b27ceb4c7fb1bcd98a58d25e1153642eb4d01e'],
  'Manifold Trading': [0, '0x091144e651b334341eabdbbbfed644ad0100023e'],
  'Multicoin Capital': [0, '0xd4d56a30a4a745f8ba732e8b453b7066260fbc10'],
  Paradigm: [
    0,
    '0x75c1e71165f7a0be552cb38bdca42a07f6ee85a6',
    '0x9f61eab0c9a3c326e6bf19de9050f5eec6af8441',
    '0xeaa38328a708306549b85636a651ec32f00bcd84',
    '0x17f231e2fb8209fcaaebe44753a6abb0c996c984',
    '0xfe7409d80806b7477b55837f741f726809a0785b',
    '0x14972b3f0140ad3e80f191d4b3f5728d7ee5a652',
    '0x0a319407fdbe2776400abfcf17eaa706051bb0ad',
    '0x8b30c22c6610be016d13c4a6cfc23986e911d914',
    '0x555102344c2ae206d95ad15dea55ebd786f9c32a',
    '0x1592f68a5f481f2456f5811f8102bad4f3b8d3fd',
    '0x68d756cdc20175714853c6a6a778287eb96680ee',
    '0xe0fde89a3f91daa735db0a0c54a385914ca7c1fc',
    '0x9703a5fbbeb3ff5f779f953ddd5a6206fa39e05d',
  ],
  'QCP Capital': [0, '0xb798aef79972ce8f73d47b9ebbcda6bbb7ec4fbf'],
  'Selini Capital': [
    0,
    '0x7ab80d2c05e5ed068454f4a7553047c8d0ff8136',
    '0x76987ceada087975a0cedef7753f25bf86234480',
    '0xd89e1de57f0495550e8030397834471b9e71949c',
    '0xb640e18c1ef6cf37b23fe8cfe4961d023c88a3de',
  ],
  'Tag Capital': [0, '0x5f94a51948d2376ad34a6fadfa2544e651b74b96'],
  'Union Square Ventures': [0, '0xc6694748b323ca21817c1c86fcc99956c9ce92d3'],
  Wintermute: [
    2,
    '0xecb63caa47c7c4e77f60f1ce858cf28dc2b82b00',
    '0x7be1cba648ebe1ab8084244d23f28d68a86480d8',
    '0xfb78aa8f38843629e89951d9db6fdc398d75e0a3',
  ],
};
const BY = new Map(Object.entries(LIST).flatMap(([n, [by, ...l]]) => l.map((a) => [a, { n, by }])));
const SAID = [
  'from a public directory of Hyperliquid addresses',
  'the name this account gave itself on Hyperliquid',
  'from Arkham and Nansen, quoted by the press',
];
export const FUNDS = [...BY.keys()];
/** the firm an address is said to belong to, or '' */
export const firmOf = (a) => BY.get(String(a || '').toLowerCase())?.n || '';
/** where its name comes from, for the tip beside it */
export const firmTip = (a) => {
  const f = BY.get(String(a || '').toLowerCase());
  return f ? `${f.n}: ${SAID[f.by]}. ${f.by === 1 ? '' : 'The firm has not confirmed it.'}`.trim() : '';
};
