var _ = require("lodash");
var moment = require('moment');
var crypto = require('crypto');
var adminCertiModels = require("../../../models/system_admin/admin_certificate");
var commonModels = require("../../../models/common");
// const CommonService = require("../../services/Common/CommonService");
class AdminCertificateService {
    constructor() {
      this.AC_MODELS = adminCertiModels;
      this.COMMON_MODELS = commonModels;
    }

    async GetCertificateForPrintService(certificateId) {
      const found = await this.AC_MODELS.GetCertificateForPrintModel(certificateId);
      return found.status && found.result.length === 1 ? found.result[0] : null;
    }
    
    async GetSomeOldCertificateService(lastSaveLimit) {
      try {
        // console.log("SER", lastSaveLimit);
        // let lastSavedCertificate = [];
        const oldCertificates = await this.AC_MODELS.GetSomeOldCerticatesModel(lastSaveLimit);
        if(oldCertificates.status && oldCertificates.result.length > 0) {
          // console.log("oldCertificates.result", oldCertificates.result)
          // _.each(oldCertificates.result, function(v, k) {      
          //   lastSavedCertificate.push({
          //     id: v.id,
          //     serial_no: v.serial_no,
          //     s_name: v.s_name,
          //     f_name: v.f_name,
          //     m_name: v.m_name,
          //     session: v.session,
          //     course_title: v.course_title,
          //     passing_year: v.passing_year,
          //     result: v.result,
          //     is_insert_or_update: v.is_insert_or_update,
          //     is_approved: v.is_approved,
          //     is_print: v.is_print,
          //     is_received: v.is_received,
          //     certificate_pdf_path: v.certificate_pdf_path,
          //     is_received_by_std: v.is_received_by_std,
          //     received_date: v.received_date,
          //     qr_code_path: v.qr_code_path,
          //     generated_at: v.generated_at,
          //     generated_by: v.generated_by,
          //     is_generated: v.is_generated,
          //     issue_date: v.issue_date,
          //     reg_no: v.reg_no,
          //     passport_no: v.passport_no,
          //     roll_no: v.roll_no,
          //     course_duration: v.course_duration,
          //     exam_month: v.exam_month,
          //     institute_name: v.institute_name,
          //     cgpa: v.cgpa,
          //     result_publish_date: v.result_publish_date,
          //     update_request: v.update_request,
          //     update_req_user_id: v.update_req_user_id,
          //     created_at: v.created_at,
          //     updated_at: v.updated_at,
          //     created_by: v.created_by,
          //     updated_by: v.updated_by,
          //     photo_path: v.photo_path,
          //     photo_updated_at: v.photo_updated_at,
          //     photo_updated_by: v.photo_updated_by
          //   });
          // });
					return {
						status: true,
						result: oldCertificates.result
					}
        } else {
					return {
						status: false,
						err: err
					}
        }
      } catch(err) {
        return {
          status: false,
          err: err
        }
      }
    }

    async SaveOldWayCertificateService(postData) {
      try {
        postData.verification_token = crypto.randomBytes(32).toString('hex');
        // First check serino already exist or not?
        let data = {
          s_name : '',
          serial_no : postData.serial_no,
        }
        const isAllReadySerialExist = await this.AC_MODELS.FoundCertificateModel(data);
        // console.log("isAllReadySerialExist", isAllReadySerialExist.status)
        // console.log("isAllReadySerialExist.result?.count", isAllReadySerialExist.result?.length)
        // return;
        if(isAllReadySerialExist.status && isAllReadySerialExist.result.length >= 1) {
          return {
						status: false,
						errMsg: 'Certificate serial number already exist, please check and try to save with another serial number'
					}          
        } else {
          console.log("innnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn")
          const oldWayCert = await this.AC_MODELS.SaveOldWayCertificateModel(postData);
          if(oldWayCert.status && oldWayCert.result.affectedRows == 1) {
            return {
              status: true,
              sucMsg: 'A old way certificate info saved successfully'
            }
          } else {
            return {
              status: false,
              errMsg: 'Certificate info not saved'
            }
          }
        }        
      } catch(err) {
        return {
          status: false,
          errMsg: err
        }
      }
    }

    async FindCertificateService(data, user_id) {
      try {
        let s_name = data.s_name;
				let serial_no = data.serial_no;
        let certificates = [];
        if(s_name || serial_no) {
          const foundCert = await this.AC_MODELS.FoundCertificateModel(data);
          if(foundCert.status && foundCert.result.length > 0) {
            _.each(foundCert.result, (v, k) => {
              certificates.push({
                id: v.id,
                serial_no: v.serial_no,
                s_name: v.s_name,
                f_name: v.f_name,
                m_name: v.m_name,
                session: v.session,
                course_title: v.course_title,
                passing_year: v.passing_year,
                result: v.result,

                reg_no: v.reg_no,
                roll_no: v.roll_no,
                course_duration: v.course_duration,
                exam_month: v.exam_month,
                exam_year: v.exam_year,
                cgpa: v.cgpa,
                result_publish_date: v.result_publish_date,
                issue_date: v.issue_date,
                received_date: v.received_date,

                is_insert_or_update: v.is_insert_or_update == 0 ? 'No' : 'Yes '+ v.is_insert_or_update + ' Update',
                is_approved: v.is_approved == 1 ? 'Yes' :'No',
                is_print: v.is_print == 1 ? 'Yes' :'No',
                is_received: v.is_received == 1 ? 'Yes' :'No',
                received_date: v.received_date == null ? 'Not Applicable' :moment(v.received_date).format('L'),
                update_request: v.update_request,
                update_btn_is_enable: (user_id == v.update_req_user_id) ? '' : ((v.update_request >= 1) ? 'disabled' : ''),
                certificate_pdf_path: v.certificate_pdf_path || '',
                is_generated: v.is_generated == 1 ? 'Yes' : 'No',
              });
            });
            // console.log('ss', certificates)
            return {
              status: true,
              result: certificates,
              sucMsg: 'Find Certificates are showing below'
            }
          } else {
            return {
              status: false,
              errMsg: 'Certificate info not found'
            }
          }
        } else {
          return{
            status: false,
            errMsg: 'Student Name or Serial can not be empty'
          }
        }
      } catch(err) {
        console.log(err)
        return{
          status: false,
          errMsg: err
        }
      }
    }

    async CertificateEditRequestService(certificate_id, user_id) {
      try {
        if(certificate_id) {
          const isEditReqExist = await this.AC_MODELS.IsCertEditReqExistModel(certificate_id);
          if(isEditReqExist.status && isEditReqExist.result.length == 1) {
            if(isEditReqExist.result[0].update_request == 1) {
              return{
                status: false,
                errMsg: 'Already have a pending update request'
              }
            } else {
              const editReq = await this.AC_MODELS.CertificateEditRequestModel(certificate_id, user_id);
              if(editReq.status && editReq.result.affectedRows == 1) {
                const reCallEditReqData = await this.AC_MODELS.CertificateDataRecallAndInsetToBackupModel(certificate_id, user_id);
                if(reCallEditReqData.status && editReq.result.affectedRows == 1) {
                  return {
                    status: true,
                    sucMsg: 'Certificate Edit Request Successfully Send To Admin'
                  }
                } else {
                  return {
                    status: false,
                    errMsg: 'Unable to request edit certificate 4'
                  }
                }                
              } else {
                return {
                  status: false,
                  errMsg: 'Unable to request edit certificate 1'
                }
              }
            }            
          } else {
            return{
              status: false,
              errMsg: 'Unable to request edit certificate 2'
            }
          }          
        } else {
          return{
            status: false,
            errMsg: 'Unable to request edit certificate 3'
          }
        }
      } catch(err) {
        console.log(err)
        return{
          status: false,
          errMsg: err
        }
      }
    }

    async GetoldCertInfoByIdService(user_id, certificate_id) {
      try {
        var singleCertInfo = await this.AC_MODELS.GetoldCertInfoByIdModel(user_id, certificate_id);
        // console.log("singleCertInfo", singleCertInfo.result)
        if(singleCertInfo.status && singleCertInfo.result.length == 1) {
          return {
            status: true,
            result: singleCertInfo.result[0]
          }
        } else {
          return {
            status: false,
            result: []
          }
        }
      } catch(err) {
        return {
          status: false,
          err: err
        }
      }
    }

    async CertUpdateByIdService(update_data) {
      try {
        let _update_data = update_data;        
        let serial_no = update_data.serial_no;
        let id = update_data.id;
        delete _update_data.id;
        delete _update_data.serial_no;
        var oneCertUpdate = await this.AC_MODELS.CertUpdateByIdModel(_update_data, id);
        // console.log("_update_data", _update_data);
        // console.log("id", id);
        if(oneCertUpdate.status && oneCertUpdate.result.affectedRows == 1) {
          return {
            status: true,
          }
        } else {
          return {
            status: false,
          }
        }
      } catch(err) {
        return {
          status: false,
          err: err
        }
      }
    }

    async updateBackupCertificateStatus(id, serial_no) {
      try {
        var backupCertUpdate = await this.AC_MODELS.updateBackupCertificateStatusModel(id, serial_no);
        if(backupCertUpdate.status && backupCertUpdate.result.affectedRows == 1) {
          return {
            status: true,
          }
        } else {
          return {
            status: false,
          }
        }
      } catch(err) {
        return {
          status: false,
          err: err
        }
      }
    }

    async CheckCertUpdatePermissionService(certificate_id, user_id) {
      try {
        var hasPerm = await this.AC_MODELS.CheckCertUpdatePermissionModel(certificate_id, user_id);
        // console.log('hasPerm', hasPerm)
        if(hasPerm.status && hasPerm.result.length == 1) {
          return {
            status: true,
          }
        } else {
          return {
            status: false,
          }
        }
      } catch(err) {
        return {
          status: false,
          err: err
        }
      }
    }
    
    async CertEditReqCancelService(certificate_id, user_id) {
      try {
        var isCancel = await this.AC_MODELS.CertEditReqCancelModel(certificate_id, user_id);
        console.log('isCancel', isCancel)
        if(isCancel.status && isCancel.result.changedRows == 1) {
          return {
            status: true,
            sucMsg: 'Certificate update request cancel successfullly.'
          }
        } else {
          return {
            status: false,
            errMsg: 'Unable to cancel certificate update request!'
          }
        }
      } catch(err) {
        return {
          status: false,
          errMsg: err
        }
      }
    }

    async AllowEditReqService(certificate_id, user_id) {
      try {
        var isAllow = await this.AC_MODELS.AllowEditReqModel(certificate_id, user_id);
        console.log('isAllow', isAllow)
        if(isAllow.status && isAllow.result.changedRows == 1) {
          return {
            status: true,
            sucMsg: 'Certificate update request allowed successfullly.'
          }
        } else {
          return {
            status: false,
            errMsg: 'Unable to allow certificate update request!'
          }
        }
      } catch(err) {
        return {
          status: false,
          errMsg: err
        }
      }
    }

    async IsAllowEditReqForCurrentUserService(certificate_id, user_id) {
      try {
        var isIdAllow = await this.AC_MODELS.IsAllowEditReqForCurrentUserModel(certificate_id, user_id);
        console.log('isIdAllow', isIdAllow.result.length)
        if(isIdAllow.status && isIdAllow.result.length == 1) {
          return {
            status: true,
            sucMsg: 'Certificate update allow For this user.'
          }
        } else {
          return {
            status: false,
            errMsg: 'Certificate update Not Allow for this user!'
          }
        }
      } catch(err) {
        return {
          status: false,
          errMsg: err
        }
      }
    }

    async GenerateCertificatePdfService(certificate_id, user_id, is_regenerate = false) {
      try {
        const id = parseInt(certificate_id, 10);
        if(!Number.isInteger(id) || id <= 0) {
          return { status: false, errMsg: 'Certificate ID is missing.' };
        }
        
        const certInfo = await this.AC_MODELS.GetApprovedCertificateByIdModel(id);
        if(!certInfo.status || certInfo.result.length !== 1) {
          return { status: false, errMsg: 'Certificate is not approved yet.' };
        }
        //====================???Need Remove the line Kallol
        // console.log("certInfo.result[0]", certInfo.result[0])
        // return;
        const CertificatePdfService = require('./CertificatePdfService');
        const generated = await CertificatePdfService.generate(certInfo.result[0]);
        const updateData = {
          certificate_pdf_path: generated.publicPath,
          qr_code_path: generated.qrCodePath,
          generated_at: moment().format('YYYY-MM-DD HH:mm:ss'),
          generated_by: user_id,
          is_generated: 1,
          issue_date: certInfo.result[0].issue_date || moment().format('YYYY-MM-DD'),
          is_print: 1,
        };
        const saved = await this.AC_MODELS.UpdateGeneratedCertificateModel(id, updateData);
        if(saved.status && saved.result.affectedRows === 1) {
          return {
            status: true,
            sucMsg: is_regenerate ? 'Certificate regenerated successfully.' : 'Certificate generated successfully.',
            result: {
              certificate_pdf_path: generated.publicPath,
              qr_code_path: generated.qrCodePath,
              verification_url: generated.verificationUrl,
            }
          };
        }
        return { status: false, errMsg: 'Database fields missing. Please run certificate generation SQL update.' };
      } catch(err) {
        console.log(err);
        const message = err.message || err;
        if(String(message).indexOf('Certificate template PDF not found') !== -1) {
          return { status: false, errMsg: 'Certificate template not found. Please upload blank-certificate.pdf.' };
        }
        if(String(message).indexOf('Unknown column') !== -1) {
          return { status: false, errMsg: 'Database fields missing. Please run certificate generation SQL update.' };
        }
        return { status: false, errMsg: message || 'PDF generation failed. Please check server logs.' };
      }
    }

    async CertificateRearrangeService () {      
      const reArrange = await this.AC_MODELS.CertificateRearrangeModel();
    }

    
}

module.exports = AdminCertificateService;
