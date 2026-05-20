import { BaseRepository } from './BaseRepository';
import { TABLES } from '../types';
import type {
  EmployeeEntity, EmployeePositionEntity, EmployeeAttendanceEntity,
  EmployeeLeaveRequestEntity, EmployeeFieldTripEntity,
  EmployeeBonusEntity, EmployeeDeductionEntity, EmployeeAuditLogEntity,
  EmployeePerformanceReviewEntity, PayrollEntity, CommissionPeriodEntity,
  CommissionCalculationEntity,
} from '../types';

export class EmployeeRepository extends BaseRepository<EmployeeEntity> {
  private positionRepo: BaseRepository<EmployeePositionEntity>;
  private attendanceRepo: BaseRepository<EmployeeAttendanceEntity>;
  private leaveRepo: BaseRepository<EmployeeLeaveRequestEntity>;
  private fieldTripRepo: BaseRepository<EmployeeFieldTripEntity>;
  private bonusRepo: BaseRepository<EmployeeBonusEntity>;
  private deductionRepo: BaseRepository<EmployeeDeductionEntity>;
  private auditLogRepo: BaseRepository<EmployeeAuditLogEntity>;
  private performanceRepo: BaseRepository<EmployeePerformanceReviewEntity>;
  private payrollRepo: BaseRepository<PayrollEntity>;
  private commissionPeriodRepo: BaseRepository<CommissionPeriodEntity>;
  private commissionCalcRepo: BaseRepository<CommissionCalculationEntity>;

  constructor() {
    super(TABLES.EMPLOYEES as any);
    this.positionRepo = new BaseRepository<EmployeePositionEntity>(TABLES.EMPLOYEE_POSITIONS as any);
    this.attendanceRepo = new BaseRepository<EmployeeAttendanceEntity>(TABLES.EMPLOYEE_ATTENDANCE as any);
    this.leaveRepo = new BaseRepository<EmployeeLeaveRequestEntity>(TABLES.EMPLOYEE_LEAVE_REQUESTS as any);
    this.fieldTripRepo = new BaseRepository<EmployeeFieldTripEntity>(TABLES.EMPLOYEE_FIELD_TRIPS as any);
    this.bonusRepo = new BaseRepository<EmployeeBonusEntity>(TABLES.EMPLOYEE_BONUSES as any);
    this.deductionRepo = new BaseRepository<EmployeeDeductionEntity>(TABLES.EMPLOYEE_DEDUCTIONS as any);
    this.auditLogRepo = new BaseRepository<EmployeeAuditLogEntity>(TABLES.EMPLOYEE_AUDIT_LOG as any);
    this.performanceRepo = new BaseRepository<EmployeePerformanceReviewEntity>(TABLES.EMPLOYEE_PERFORMANCE_REVIEWS as any);
    this.payrollRepo = new BaseRepository<PayrollEntity>(TABLES.PAYROLL as any);
    this.commissionPeriodRepo = new BaseRepository<CommissionPeriodEntity>(TABLES.COMMISSION_PERIODS as any);
    this.commissionCalcRepo = new BaseRepository<CommissionCalculationEntity>(TABLES.COMMISSION_CALCULATIONS as any);
  }

  async findByStore(storeId: string): Promise<EmployeeEntity[]> {
    return this.findAll({ filter: { store_id: storeId, is_active: true } as any });
  }

  async findByPosition(positionId: string): Promise<EmployeeEntity[]> {
    return this.findAll({ filter: { position_id: positionId, is_active: true } as any });
  }

  async getPositions(): Promise<EmployeePositionEntity[]> {
    return this.positionRepo.findAll({ filter: { is_active: true } as any });
  }

  async createPosition(data: Partial<EmployeePositionEntity>): Promise<EmployeePositionEntity> {
    return this.positionRepo.create(data as any) as Promise<EmployeePositionEntity>;
  }

  async updatePosition(id: string, changes: Partial<EmployeePositionEntity>): Promise<EmployeePositionEntity | undefined> {
    return this.positionRepo.update(id, changes as any) as Promise<EmployeePositionEntity | undefined>;
  }

  async recordAttendance(params: {
    employeeId: string;
    storeId?: string;
    date: string;
    clockIn: string;
    clockOut?: string;
    status: string;
    lateMinutes?: number;
    notes?: string;
  }): Promise<EmployeeAttendanceEntity> {
    const existing = await this.attendanceRepo.findOne({
      employee_id: params.employeeId,
      attendance_date: params.date,
    } as any);

    if (existing) {
      return this.attendanceRepo.update(existing.id, {
        clock_in: params.clockIn,
        clock_out: params.clockOut || existing.clock_out,
        status: params.status,
        late_minutes: params.lateMinutes || 0,
        notes: params.notes || '',
      } as any) as Promise<EmployeeAttendanceEntity>;
    }

    return this.attendanceRepo.create({
      employee_id: params.employeeId,
      store_id: params.storeId || null,
      attendance_date: params.date,
      clock_in: params.clockIn,
      clock_out: params.clockOut || '',
      status: params.status,
      late_minutes: params.lateMinutes || 0,
      notes: params.notes || '',
    } as any) as Promise<EmployeeAttendanceEntity>;
  }

  async getAttendance(employeeId: string, startDate: string, endDate: string): Promise<EmployeeAttendanceEntity[]> {
    return this.attendanceRepo.query({
      index: 'employee_id',
      equals: employeeId,
      filter: (a: any) => a.attendance_date >= startDate && a.attendance_date <= endDate,
    }) as Promise<EmployeeAttendanceEntity[]>;
  }

  async createLeaveRequest(params: {
    employeeId: string;
    leaveType: string;
    startDate: string;
    endDate: string;
    totalDays: number;
    reason: string;
  }): Promise<EmployeeLeaveRequestEntity> {
    return this.leaveRepo.create({
      employee_id: params.employeeId,
      leave_type: params.leaveType,
      start_date: params.startDate,
      end_date: params.endDate,
      total_days: params.totalDays,
      reason: params.reason,
      status: 'pending',
      approved_by: null,
    } as any) as Promise<EmployeeLeaveRequestEntity>;
  }

  async updateLeaveRequestStatus(id: string, status: string, approvedBy?: string): Promise<EmployeeLeaveRequestEntity | undefined> {
    return this.leaveRepo.update(id, { status, approved_by: approvedBy || null } as any) as Promise<EmployeeLeaveRequestEntity | undefined>;
  }

  async createFieldTrip(params: {
    employeeId: string;
    storeId?: string;
    tripType: string;
    destination: string;
    purpose: string;
    clientName: string;
    clientPhone: string;
  }): Promise<EmployeeFieldTripEntity> {
    return this.fieldTripRepo.create({
      employee_id: params.employeeId,
      store_id: params.storeId || null,
      trip_type: params.tripType,
      destination: params.destination,
      purpose: params.purpose,
      client_name: params.clientName,
      client_phone: params.clientPhone,
      departure_time: new Date().toISOString(),
      return_time: '',
      status: 'in_progress',
      notes: '',
      result_notes: '',
    } as any) as Promise<EmployeeFieldTripEntity>;
  }

  async addBonus(params: {
    employeeId: string;
    bonusType: string;
    amount: number;
    reason: string;
    date?: string;
  }): Promise<EmployeeBonusEntity> {
    return this.bonusRepo.create({
      employee_id: params.employeeId,
      bonus_type: params.bonusType,
      amount: params.amount,
      reason: params.reason,
      bonus_date: params.date || new Date().toISOString(),
      approval_status: 'pending',
    } as any) as Promise<EmployeeBonusEntity>;
  }

  async addDeduction(params: {
    employeeId: string;
    deductionType: string;
    amount: number;
    reason: string;
    date?: string;
  }): Promise<EmployeeDeductionEntity> {
    return this.deductionRepo.create({
      employee_id: params.employeeId,
      deduction_type: params.deductionType,
      amount: params.amount,
      reason: params.reason,
      deduction_date: params.date || new Date().toISOString(),
      approval_status: 'pending',
    } as any) as Promise<EmployeeDeductionEntity>;
  }

  async createPayroll(params: {
    employeeId: string;
    periodStart: string;
    periodEnd: string;
    baseSalary: number;
    commissionAmount?: number;
    bonusAmount?: number;
    overtimeAmount?: number;
    grossPay: number;
    deductionTotal?: number;
    taxDeduction?: number;
    netPay: number;
    notes?: string;
  }): Promise<PayrollEntity> {
    return this.payrollRepo.create({
      employee_id: params.employeeId,
      period_start: params.periodStart,
      period_end: params.periodEnd,
      base_salary: params.baseSalary,
      commission_amount: params.commissionAmount || 0,
      bonus_amount: params.bonusAmount || 0,
      overtime_amount: params.overtimeAmount || 0,
      gross_pay: params.grossPay,
      deduction_total: params.deductionTotal || 0,
      tax_deduction: params.taxDeduction || 0,
      net_pay: params.netPay,
      status: 'pending',
      payment_date: '',
      payment_method: '',
      notes: params.notes || '',
    } as any) as Promise<PayrollEntity>;
  }

  async getCommissionPeriods(): Promise<CommissionPeriodEntity[]> {
    return this.commissionPeriodRepo.findAll({ filter: { is_active: true } as any });
  }

  async createCommissionCalculation(data: Partial<CommissionCalculationEntity>): Promise<CommissionCalculationEntity> {
    return this.commissionCalcRepo.create(data as any) as Promise<CommissionCalculationEntity>;
  }

  async getPayrollHistory(employeeId: string, limit?: number): Promise<PayrollEntity[]> {
    return this.payrollRepo.findAll({
      filter: { employee_id: employeeId } as any,
      orderBy: { field: 'period_end', direction: 'desc' },
      limit,
    }) as Promise<PayrollEntity[]>;
  }

  async getBonuses(employeeId: string): Promise<EmployeeBonusEntity[]> {
    return this.bonusRepo.findAll({ filter: { employee_id: employeeId } as any, orderBy: { field: 'bonus_date', direction: 'desc' } }) as Promise<EmployeeBonusEntity[]>;
  }

  async getDeductions(employeeId: string): Promise<EmployeeDeductionEntity[]> {
    return this.deductionRepo.findAll({ filter: { employee_id: employeeId } as any, orderBy: { field: 'deduction_date', direction: 'desc' } }) as Promise<EmployeeDeductionEntity[]>;
  }
}

export const employeeRepository = new EmployeeRepository();
