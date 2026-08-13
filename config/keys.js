var mysql = require("mysql");
console.log({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  pass: process.env.DB_PASS,
  database: process.env.DB_NAME
});
var connection = mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  // user: "bttcprei_kallolray",
  // password: "yy-hJ[PZM5AM",
  database: process.env.DB_NAME,
  multipleStatements: true,
});



module.exports = { connection };
