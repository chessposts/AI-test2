var global = require('./global');

class ChatClient {
    constructor(params) {
        this.canvas = global.canvas;
        this.socket = global.socket;
        this.mobile = global.mobile;
        this.player = global.player;
        var self = this;
        this.commands = {};
        var input = document.getElementById('chatInput');
        input.addEventListener('keypress', this.sendChat.bind(this));
        input.addEventListener('keyup', function(key) {
            input = document.getElementById('chatInput');
            key = key.which || key.keyCode;
            if (key === global.KEY_ESC) {
                input.value = '';
                self.canvas.cv.focus();
            }
        });
        global.chatClient = this;
    }

    // TODO: Break out many of these GameControls into separate classes.

    registerFunctions() {
        var self = this;
        this.registerCommand('ping', 'Check your latency.', function () {
            self.checkLatency();
        });

        this.registerCommand('dark', 'Toggle dark mode.', function () {
            self.toggleDarkMode();
        });

        this.registerCommand('border', 'Toggle visibility of border.', function () {
            self.toggleBorder();
        });

        this.registerCommand('mass', 'Toggle visibility of mass.', function () {
            self.toggleMass();
        });

        this.registerCommand('continuity', 'Toggle continuity.', function () {
            self.toggleContinuity();
        });

        this.registerCommand('roundfood', 'Toggle food drawing.', function () {
            self.toggleRoundFood();
        });

        this.registerCommand('help', 'Information about the chat commands.', function () {
            self.printHelp();
        });

        this.registerCommand('login', 'Login as an admin.', function (args) {
            self.socket.emit('pass', args);
        });

        this.registerCommand('kick', 'Kick a player, for admins only.', function (args) {
            self.socket.emit('kick', args);
        });
        global.chatClient = this;
    }

    // Chat box implementation for the users.
    addChatLine(name, message, me) {
        if (this.mobile) {
            return;
        }
        var newline = document.createElement('li');

        // Colours the chat input correctly.
        newline.className = (me) ? 'me' : 'friend';
        newline.innerHTML = '<b>' + ((name.length < 1) ? 'An unnamed cell' : name) + '</b>: ';
        newline.appendChild(document.createTextNode(message));

        this.appendMessage(newline);
    }

    // Chat box implementation for the system.
    addSystemLine(message) {
        if (this.mobile) {
            return;
        }
        var newline = document.createElement('li');

        // Colours the chat input correctly.
        newline.className = 'system';
        newline.innerHTML = message;

        // Append messages to the logs.
        this.appendMessage(newline);
    }

    // Places the message DOM node into the chat box.
    appendMessage(node) {
        if (this.mobile) {
            return;
        }
        var chatList = document.getElementById('chatList');
        if (chatList.childNodes.length > 10) {
            chatList.removeChild(chatList.childNodes[0]);
        }
        chatList.appendChild(node);
    }

    // Sends a message or executes a command on the click of enter.
    sendChat(key) {
        var commands = this.commands,
            input = document.getElementById('chatInput');

        key = key.which || key.keyCode;

        if (key === global.KEY_ENTER) {
            var text = input.value.replace(/(<([^>]+)>)/ig,'');
            if (text !== '') {

                // Chat command.
                if (text.indexOf('-') === 0) {
                    var args = text.substring(1).split(' ');
                    if (commands[args[0]]) {
                        commands[args[0]].callback(args.slice(1));
                    } else {
                        this.addSystemLine('Unrecognized Command: ' + text + ', type -help for more info.');
                    }

                // Allows for regular messages to be sent to the server.
                } else {
                    this.socket.emit('playerChat', { sender: this.player.name, message: text });
                    this.addChatLine(this.player.name, text, true);
                }

                // Resets input.
                input.value = '';
                this.canvas.cv.focus();
            }
        }
    }

    // Allows for addition of commands.
    registerCommand(name, description, callback) {
        this.commands[name] = {
            description: description,
            callback: callback
        };
    }

    // Allows help to print the list of all the commands and their descriptions.
    printHelp() {
        var commands = this.commands;
        for (var cmd in commands) {
            if (commands.hasOwnProperty(cmd)) {
                this.addSystemLine('-' + cmd + ': ' + commands[cmd].description);
            }
        }
    }

    checkLatency() {
        // Ping.
        global.startPingTime = Date.now();
        this.socket.emit('pingcheck');
    }

    // Keeps the settings menu in step when a setting is changed by a chat command.
    syncCheckbox(id, enabled) {
        document.getElementById(id).checked = enabled;
    }

    setDarkMode(enabled) {
        global.backgroundColor = enabled ? '#181818' : '#f2fbff';
        global.lineColor = enabled ? '#ffffff' : '#000000';
        global.darkMode = enabled;
        this.syncCheckbox('darkMode', enabled);
        this.addSystemLine(enabled ? 'Dark mode enabled.' : 'Dark mode disabled.');
    }

    toggleDarkMode() {
        this.setDarkMode(!global.darkMode);
    }

    setBorder(enabled) {
        global.borderDraw = enabled;
        this.syncCheckbox('visBord', enabled);
        this.addSystemLine(enabled ? 'Showing border.' : 'Hiding border.');
    }

    toggleBorder() {
        this.setBorder(!global.borderDraw);
    }

    setMass(enabled) {
        global.toggleMassState = enabled ? 1 : 0;
        this.syncCheckbox('showMass', enabled);
        this.addSystemLine(enabled ? 'Viewing mass enabled.' : 'Viewing mass disabled.');
    }

    toggleMass() {
        this.setMass(global.toggleMassState === 0);
    }

    setContinuity(enabled) {
        global.continuity = enabled;
        this.syncCheckbox('continuity', enabled);
        this.addSystemLine(enabled ? 'Continuity enabled.' : 'Continuity disabled.');
    }

    toggleContinuity() {
        this.setContinuity(!global.continuity);
    }

    setRoundFood(enabled) {
        global.foodSides = enabled ? 10 : 5;
        this.syncCheckbox('roundFood', enabled);
        this.addSystemLine(enabled ? 'Food is now rounded!' : 'Food is no longer rounded!');
    }

    toggleRoundFood() {
        this.setRoundFood(global.foodSides < 10);
    }
}

module.exports = ChatClient;
