const certification = {};

certification.GetResultInfoBySerialModel = async function GetResultInfoBySerialModel(serial_no) {
    return new Promise((resolve, reject)=>{
        // db.query('SELECT * FROM new_old_nyttc_certificates WHERE serial_no = ? AND is_approved = 1', [serial_no], function(error, result, fields) {
        db.query('SELECT * FROM new_old_nyttc_certificates WHERE serial_no = ? AND is_approved = 1', [serial_no], function(error, result, fields) {
            if(error) {
                reject({ status: false, err: error });
            } else {
                // console.log("old_bttc_certificates =======================", result);
                // console.log("serial_no =======================", serial_no);
                resolve({ status: true, result: result});
            }
        });
    });
}

certification.GetResultInfoByTokenModel = function GetResultInfoByTokenModel(token) {
  return new Promise((resolve, reject) => {
    const sql = `SELECT serial_no, s_name, f_name, m_name, session, course_title,
      passing_year, result, reg_no, roll_no, course_duration, institute_name,
      cgpa, photo_path, is_approved
      FROM new_old_nyttc_certificates
      WHERE verification_token = ? AND is_approved = 1 LIMIT 1`;
    db.query(sql, [token], (error, result) => {
      if (error) reject({ status: false, err: error });
      else resolve({ status: true, result });
    });
  });
};



module.exports = certification;
