// Yathin Looops apps shown in the nine-dots launcher and on the new tab page.
const BASE = 'https://yathinlooops.pages.dev/';
const APPS = [
  { id: 'yathinai', name: 'Yathin AI', path: 'yathinai/', color: '#6750a4' },
  { id: 'destin', name: 'Destin Time', sub: 'Maps', path: 'destin/', color: '#1a73e8', glyph: 'pin' },
  { id: 'games', name: 'Game Center', path: 'games/', color: '#e8710a' },
  { id: 'maker', name: 'Maker', path: 'maker/', color: '#d93025' },
  { id: 'studybuddy', name: 'Study Buddy', path: 'studybuddy/', color: '#188038' },
  { id: 'plantdoc', name: 'Plant Doc', path: 'plantdoc/', color: '#34a853' },
  { id: 'fridgechef', name: 'Fridge Chef', path: 'fridgechef/', color: '#f29900' },
  { id: 'whattowear', name: 'What to Wear', path: 'whattowear/', color: '#c5221f' },
  { id: 'classview', name: 'ClassView', path: 'classview/', color: '#1967d2' },
  { id: 'magiccursor', name: 'Magic Cursor', path: 'magiccursor/', color: '#9334e6' },
  { id: 'finko', name: 'Finko', path: 'finko/', color: '#12b5cb' },
  { id: 'quizlooop', name: 'Quiz Looop', path: 'quizlooop/', color: '#e52592' },
  { id: 'textlift', name: 'TextLift', path: 'textlift/', color: '#5f6368' },
  { id: 'tripready', name: 'Trip Ready', path: 'tripready/', color: '#007b83' },
  { id: 'snapkit', name: 'Snap Kit', path: 'snapkit/', color: '#f538a0' },
  { id: 'pettranslator', name: 'Pet Translator', path: 'pettranslator/', color: '#b06000' },
  { id: 'brickbuilder', name: 'Brick Builder', path: 'brickbuilder/', color: '#ea4335' },
  { id: 'shopncode', name: 'Shop n Code', path: 'shopncode/', color: '#174ea6' },
  { id: 'screenread', name: 'Screen Read', path: 'screenread/', color: '#3c4043' },
  { id: 'dinorun', name: 'Dino Run', path: 'dinorun/', color: '#137333' }
];
const STORE_URL = BASE + 'store/';
module.exports = { BASE, APPS, STORE_URL };
