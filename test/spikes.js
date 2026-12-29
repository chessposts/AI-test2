/*jshint expr:true */

const expect = require('chai').expect;
const config = require('../config');
const mapUtils = require('../src/server/map/map');

const { Player } = mapUtils.playerUtils;
const { gameWidth, gameHeight } = config;

const newPlayer = (mass, target, x = 1000, y = 2500) => {
  const player = new Player('p');
  player.init({ x, y }, mass);
  player.target = target;
  return player;
};
const move = (player, ticks) => {
  for (let i = 0; i < ticks; i++) player.move(config.slowBase, gameWidth, gameHeight, 1.5);
};

describe('splitting', () => {
  it('should fly far past a nearby mouse position', () => {
    const player = newPlayer(100, { x: 60, y: 0 });
    player.userSplit(16, 10);
    expect(player.cells.length).to.equal(2);
    const start = player.cells[1].x;
    move(player, 45);
    expect(player.cells[1].x - start).to.be.above(700);
    expect(player.cells[1].y).to.be.closeTo(2500, 60);
  });

  it('should return to normal movement afterwards', () => {
    const player = newPlayer(100, { x: 300, y: 0 });
    player.userSplit(16, 10);
    move(player, 60);
    expect(player.cells[1].launchDirection).to.equal(null);
    expect(player.cells[1].speed).to.equal(player.cells[0].speed);
  });
});

describe('green spikes', () => {
  const setup = () => {
    const map = new mapUtils.Map(config);
    map.viruses.addNew(1);
    Object.assign(map.viruses.data[0], { x: 1300, y: 2500 });
    return map;
  };
  const throwMass = (map, player) => {
    map.massFood.addNew(player, 0, config.fireFood);
    for (let i = 0; i < 60; i++) {
      map.massFood.move(gameWidth, gameHeight);
      map.viruses.move(gameWidth, gameHeight);
      map.massFood.remove(map.viruses.feed(map.massFood.data));
    }
  };

  it('should shoot a new spike away from the thrower after 100 mass', () => {
    const map = setup();
    const player = newPlayer(300, { x: 300, y: 0 });
    const radius = map.viruses.data[0].radius;
    for (let i = 0; i < 4; i++) throwMass(map, player);
    expect(map.viruses.data.length).to.equal(1);
    expect(map.viruses.data[0].radius).to.be.above(radius);
    throwMass(map, player);
    expect(map.viruses.data.length).to.equal(2);
    expect(map.massFood.data.length).to.equal(0);
    for (let i = 0; i < 60; i++) map.viruses.move(gameWidth, gameHeight); // Until it has landed
    const [old, shot] = map.viruses.data;
    expect([old.x, old.radius, old.fedMass]).to.deep.equal([1300, radius, 0]);
    expect(shot.x).to.be.above(1300 + 700);
    expect(shot.y).to.equal(2500);
    expect(shot.isFlying()).to.equal(false);
  });

  it('should keep shot spikes inside the map', () => {
    const map = setup();
    const virus = map.viruses.data[0];
    virus.x = gameWidth - 200;
    virus.launch({ x: 1, y: 0 });
    for (let i = 0; i < 60; i++) map.viruses.move(gameWidth, gameHeight);
    expect(virus.x).to.equal(gameWidth - virus.radius);
  });
});

describe('leaderboard', () => {
  it('should include rounded scores, highest first', () => {
    const map = new mapUtils.Map(config);
    [12.4, 99.6].forEach(mass => map.players.pushNew(newPlayer(mass, { x: 0, y: 0 })));
    expect(map.players.getTopPlayers().map(player => player.score)).to.deep.equal([100, 12]);
  });
});
