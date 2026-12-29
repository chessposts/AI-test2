module.exports = {
    host: "0.0.0.0",
    port: 3000,
    logpath: "logger.php",
    foodMass: 1,
    fireFood: 20,
    limitSplit: 16,
    defaultPlayerMass: 10,
	virus: {
        fill: "#33ff33",
        stroke: "#19D119",
        strokeWidth: 20,
        defaultMass: {
            from: 100,
            to: 150
        },
        reward: 100, // Mass gained by destroying a virus
        feedToSplit: 100, // Mass that has to be thrown into a virus to shoot a new one out of it
        uniformDisposition: false,
	},
    gameWidth: 5000,
    gameHeight: 5000,
    // Set the ADMIN_PASS environment variable to enable admin login. Never write the password in this file.
    adminPass: process.env.ADMIN_PASS || "",
    maxLoginAttempts: 5,
    loginBlockMinutes: 10,
    // Bots fill the game up to this many players. Set to 0 for no bots.
    minPlayers: 10,
    // Every bot gets its own size limit up to this mass. Most are small, so that new players stand a chance.
    botMaxMass: 400,
    // Largest area (in pixels) a player can ask to see.
    maxScreenWidth: 3440,
    maxScreenHeight: 1440,
    gameMass: 20000,
    maxFood: 1000,
    maxVirus: 50,
    slowBase: 4.5,
    logChat: 0,
    networkUpdateFactor: 40,
    maxHeartbeatInterval: 5000,
    foodUniformDisposition: true,
    newPlayerInitialPosition: "farthest",
    massLossRate: 1,
    minMassLoss: 50,
    sqlinfo: {
      fileName: "db.sqlite3",
    }
};
