import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { } from 'lucide-react';
import { getCurrentUserId,getSessionOrganisationId } from '../../../../utils/authSession.js';
import {
  createTrainingData,
  updateTrainingData,
  getHRStaffTransactData,
  getTrainingTitleData,
  getTrainingTypeData,
  getHRTrainingDataByID,
  getDropDownData
} from '../../api.js';
import { getErrorMessage, toastError } from '../../../../utils/notify';
import { HR_TOASTS } from '../../toastMessages';
import { FormActions } from '../../components/HrFormControls';
import ParticipantsTable from './components/ParticipantsTable';
import { isCountOnlyOrganisation, readParticipantCount } from './trainingConfig';


// editData: the record being edited (from location.state.item, via InputForm); null when adding
export default function TrainingDataForm({ editData = null, notify }) {
  const navigate = useNavigate();

  // Organisations that enter only the number of participants (no employee selection)
  const isCountOnlyOrg = isCountOnlyOrganisation(getSessionOrganisationId());

  const trainingId =
  editData?.["Training ID"] ??
  editData?.TRAINING_ID ??
  editData?.trainingId ??
  null;

  const [formData, setFormData] = useState({
    trainingType: '',
    trainingTitle: '',
    otherTitleName: '',
    otherTypeName: '',
    fromDate: '',
    toDate: '',
    trainingSource: '',
    outsideAgencyName: '',
    country: '',
    location: '',
    expenditure: '',
    numberOfParticipant: ''
  });

  const [participants, setParticipants] = useState([
    {
        id: 1,
        staffId: '',
        name: '',
        designation: '',
        department: '',
        emp_master_id: null,
        employee_id: '',
        emp_reference_id: '',
        emp_transaction_id: null
    }
  ]);

const [trainingTypes, setTrainingTypes] = useState([]);
const [trainingTitles, setTrainingTitles] = useState([]);
const [loadingTitles, setLoadingTitles] = useState(false);

const [countries, setCountries] = useState([]);
const [isSubmitting, setIsSubmitting] = useState(false);
const [loadingCountries, setLoadingCountries] = useState(false);

const [staffList, setStaffList] = useState([]);
const [loadingStaff, setLoadingStaff] = useState(false);

const isWithinCountry = formData.trainingSource === 'Outside Agency (within country)';
const isInternational = formData.trainingSource === 'International';

// Only the titles of the latest chosen type are shown (a slow reply for an earlier type is ignored)
const titleRequest = useRef(0);

// Training Title "Others": the title is typed in
const OTHER_TITLE = '0';
const isOtherTitle = formData.trainingTitle === OTHER_TITLE;

// Defined before handleChange, which calls it
async function fetchTrainingTitles(trainingType) {
  const requestId = ++titleRequest.current;
  const organisationID = getSessionOrganisationId();

  if (!trainingType || !organisationID) {
    setTrainingTitles([]);
    return;
  }

  try {
    setLoadingTitles(true);

    const response = await getTrainingTitleData(
      organisationID,
      trainingType
    );
    if (requestId !== titleRequest.current) return; // a newer type was chosen meanwhile

    const data = response?.data;

    const rows = Array.isArray(data)
      ? data
      : Array.isArray(data?.data)
      ? data.data
      : Array.isArray(data?.recordset)
      ? data.recordset
      : Array.isArray(data?.recordsets?.[0])
      ? data.recordsets[0]
      : [];

    setTrainingTitles(rows);
  } catch (error) {
    if (requestId !== titleRequest.current) return;
    console.error( 'Training Title API failed:', error.response?.data || error.message );
    setTrainingTitles([]);
  } finally {
    if (requestId === titleRequest.current) setLoadingTitles(false);
  }
};

const handleChange = (e) => {
  const { name, value } = e.target;

  setFormData((prev) => {
    const updated = {
      ...prev,
      [name]: value
    };

    if (name === 'trainingType') {
      updated.trainingTitle = '';
      updated.otherTitleName = '';
      updated.otherTypeName = '';
    }

    if (name === 'trainingTitle') {
      updated.otherTitleName = '';
    }

    if (name === 'trainingSource') {
      updated.outsideAgencyName = '';
      updated.location = '';

      if (value === 'Inhouse') {
        updated.country = '';
      } else if (value === 'Outside Agency (within country)') {
        updated.country = '80';
      } else if (value === 'International') {
        updated.country = '';
      }
    }

    return updated;
  });

  if (name === 'trainingType') {
    setTrainingTitles([]);
    fetchTrainingTitles(value);
  }
};

useEffect(() => {
    const fetchCountries = async () => {
        setLoadingCountries(true);

        try {
            const response = await getDropDownData('mmt_country');

            const data = response?.data;

            const rows = Array.isArray(data)
                ? data
                : Array.isArray(data?.data)
                ? data.data
                : Array.isArray(data?.recordset)
                ? data.recordset
                : [];

            setCountries(rows);
        } catch (error) {
            console.error(
                'Error fetching countries:',
                error.response?.data || error.message
            );
            setCountries([]);
        } finally {
            setLoadingCountries(false);
        }
    };

    fetchCountries();
}, []);

useEffect(() => {
  const loadTrainingForEdit = async () => {
    if (!trainingId) return;

    try {
      const response = await getHRTrainingDataByID(trainingId);

      const training = response.data?.training;
      const participantRows = response.data?.participants ?? [];

      if (!training) {
        console.error("Training record not found");
        return;
      }

      const typeId = training.TRAINING_TYPE_ID ?? "";
      // A training saved with "Others" has no title id: it reopens with "Others" and its typed title
      const titleId = training.TRAINING_TITLE_ID ?? (training.other_title ? OTHER_TITLE : "");

      setFormData((prev) => ({
        ...prev,
        trainingType: String(typeId),
        trainingTitle: String(titleId),
        otherTypeName: training.other_type ?? "",
        otherTitleName: training.other_title ?? "",
        fromDate: training.from_date ? String(training.from_date).slice(0, 10) : "",
        toDate: training.to_date ? String(training.to_date).slice(0, 10) : "",
        trainingSource: training.training_source ?? "",
        outsideAgencyName: training.outside_agency_name ?? "",
        country: training.country_id != null ? String(training.country_id) : "",
        location: training.location ?? "",
        expenditure: training.expenditure ?? "",
        // Count-only organisations: the saved count (else the list row's count, else the participant rows)
        numberOfParticipant: (() => {
          const saved = readParticipantCount(training) ?? readParticipantCount(editData) ?? (participantRows.length || null);
          return saved != null ? String(saved) : "";
        })() }));

      if (typeId !== "") {
        await fetchTrainingTitles(String(typeId));
      }

      setParticipants(
        participantRows.map((p, index) => ({
          id: p.emp_transaction_id ?? p.emp_master_id ?? index + 1,
          staffId: String(p.emp_reference_id ?? ""),
          name: p.emp_name ?? "",
          designation: p.emp_post_name ?? "",
          department: p.emp_department_name ?? "",
          emp_master_id: p.emp_master_id ?? null,
          employee_id: p.employee_id ?? "",
          emp_reference_id: p.emp_reference_id ?? "",
          emp_transaction_id: p.emp_transaction_id ?? null
        }))
      );
    } catch (error) {
      console.error("Failed to load training for edit:", error);
    }
  };

  loadTrainingForEdit();
}, [trainingId]);

useEffect(() => {
  const fetchTrainingTypes = async () => {
    try {
      const response = await getTrainingTypeData();

      const data = response?.data;

      const rows = Array.isArray(data)
        ? data
        : Array.isArray(data?.data)
        ? data.data
        : Array.isArray(data?.recordset)
        ? data.recordset
        : Array.isArray(data?.recordsets?.[0])
        ? data.recordsets[0]
        : [];

      setTrainingTypes(rows);
    } catch (error) {
      console.error('Error fetching training types:', error.response?.data || error.message);
      setTrainingTypes([]);
    }
  };

  fetchTrainingTypes();
}, []);

const fetchStaff = async (organisationID) => {
  try {
    setLoadingStaff(true);

    const response = await getHRStaffTransactData(
      organisationID,
      0
    );

    const staffData = Array.isArray(response?.data)
      ? response.data
      : [];

    setStaffList(staffData);

  } catch (error) {
    console.error("Error fetching staff:", error);
    setStaffList([]);
  } finally {
    setLoadingStaff(false);
  }
};

  useEffect(() => {
    const organisationID = getSessionOrganisationId();

    // Count-only organisations select no employees, so the staff list is not needed
    if (!organisationID || isCountOnlyOrg) {
        return undefined;
    }

    // Deferred a tick so the load's setState does not run synchronously in the effect
    const timer = setTimeout(() => fetchStaff(organisationID), 0);
    return () => clearTimeout(timer);
}, [isCountOnlyOrg]);

const handleStaffChange = (rowId, staffReferenceId) => {
  const selectedStaff = staffList.find(
    staff =>
      String(
        staff.emp_reference_id ??
        staff.EMP_REFERENCE_ID ??
        ""
      ) === String(staffReferenceId)
  );

  if (!selectedStaff) {
    console.warn("Staff not found:", staffReferenceId);
    return;
  }

  setParticipants(prev =>
    prev.map(participant =>
      participant.id === rowId
        ? {
            ...participant,
            staffId: String(
              selectedStaff.emp_reference_id ??
              selectedStaff.EMP_REFERENCE_ID ??
              ""
            ),
            name:
              selectedStaff.emp_name ??
              selectedStaff.EMP_NAME ??
              selectedStaff["Employ name"] ??
              "",
            designation:
              selectedStaff.emp_post_name ??
              selectedStaff.EMP_POST_NAME ??
              selectedStaff.Designation ??
              "",
            department:
              selectedStaff.emp_department_name ??
              selectedStaff.EMP_DEPARTMENT_NAME ??
              selectedStaff["Department name"] ??
              "",
            emp_master_id:
              selectedStaff.emp_master_id ??
              selectedStaff.EMP_MASTER_ID ??
              null,
            employee_id:
              selectedStaff.employee_id ??
              selectedStaff.EMPLOYEE_ID ??
              "",
            emp_reference_id:
              selectedStaff.emp_reference_id ??
              selectedStaff.EMP_REFERENCE_ID ??
              "",
            emp_transaction_id:
              selectedStaff.emp_transaction_id ??
              selectedStaff.EMP_TRANSACTION_ID ??
              null
          }
        : participant
    )
  );
};

const handleAddParticipant = () => {
    setParticipants(prev => [
        ...prev,
        {
            id: Date.now(),
            staffId: '',
            name: '',
            designation: '',
            department: '',
            emp_master_id: null,
            employee_id: '',
            emp_reference_id: '',
            emp_transaction_id: null
        }
    ]);
};

const handleRemoveParticipant = (id) => {
    setParticipants(prev =>
        prev.filter(participant => participant.id !== id)
    );
};

  // Kept for the "Add Participant" button (participants are added from the staff list for now)
  // eslint-disable-next-line no-unused-vars
  const addParticipant = () => {
    const newId = participants.length > 0 ? Math.max(...participants.map(p => p.id)) + 1 : 1;
    setParticipants(prev => [...prev, { id: newId, staffId: '', name: '', designation: '', department: '' }]);
  };


const handleSubmit = async (e) => {
  e.preventDefault();
  if (isSubmitting) return; // a double click must not save the training twice

  try {
    const organisationID = getSessionOrganisationId();
    const userID = getCurrentUserId();

    if (
      formData.fromDate &&
      formData.toDate &&
      formData.toDate < formData.fromDate
    ) {
      notify?.(HR_TOASTS.trainingDateOrder());
      return;
    }

    // "Others" title: the typed title is required (spaces alone don't count)
    if (isOtherTitle && !formData.otherTitleName.trim()) {
      notify?.(toastError('Training Title', 'Enter the training title.'));
      return;
    }

    let participantData = [];
    let numberOfParticipant;

    if (isCountOnlyOrg) {
      // Count-only organisation: just the number of participants (a whole number, at least 1)
      const count = Number(formData.numberOfParticipant);
      if (!Number.isInteger(count) || count < 1) {
        notify?.(toastError('Number of Participants', 'Enter the number of participants (1 or more).'));
        return;
      }
      numberOfParticipant = count;
    } else {
      participantData = participants
        .filter((participant) => participant.staffId)
        .map((participant) => ({
          emp_master_id: participant.emp_master_id,
          employee_id: participant.employee_id || null,
          emp_reference_id: participant.emp_reference_id || null,
          name: participant.name || "",
          designation: participant.designation || "",
          department: participant.department || "",
          emp_transaction_id: participant.emp_transaction_id || null
        }));

      if (participantData.length === 0) {
        notify?.(HR_TOASTS.participantRequired());
        return;
      }

      if (participantData.some((p) => !p.emp_master_id || !p.name)) {
        notify?.(HR_TOASTS.participantFieldsMissing());
        return;
      }

      const empMasterIds = participantData.map((p) => String(p.emp_master_id));
      if (new Set(empMasterIds).size !== empMasterIds.length) {
        notify?.(HR_TOASTS.duplicateParticipant());
        return;
      }
      numberOfParticipant = participantData.length;
    }

    const payload = {
      trainingTitle: Number(formData.trainingTitle) || 0,
      otherTitleName: isOtherTitle ? formData.otherTitleName.trim() : null,
      trainingType: Number(formData.trainingType) || 0,
      otherTypeName: formData.otherTypeName || null,
      fromDate: formData.fromDate || null,
      toDate: formData.toDate || null,
      trainingSource: formData.trainingSource || null,
      outsideAgencyName: formData.outsideAgencyName || null,
      country: formData.country || null,
      location: formData.location || null,
      expenditure: Number(formData.expenditure) || 0,
      organisationID: Number(organisationID),
      userID: Number(userID),
      numberOfParticipant,
      participantData
    };


    setIsSubmitting(true);
    if (trainingId) {
      await updateTrainingData(
        trainingId,
        payload
      );

      notify?.(HR_TOASTS.trainingSaved(true));
    } else {
      await createTrainingData(payload);

      notify?.(HR_TOASTS.trainingSaved(false));
    }

    // replace: Back must not reopen the submitted form
    navigate("/hr/hr-management/training-details", { replace: true });

  } catch (error) {
    console.error("Error saving training data:", error);

    notify?.(HR_TOASTS.trainingSaveFailed(Boolean(trainingId), getErrorMessage(error)));
  } finally {
    setIsSubmitting(false);
  }
};

  return (
    <div className="animate-fade-in text-slate-800 dark:text-slate-100">
      <h2 className="text-xl font-bold mb-6 pb-2 border-b border-slate-200 dark:border-slate-800">
        {trainingId ? 'Update Training Data' : 'Add Training Data'}
      </h2>

      <form onSubmit={handleSubmit} className="space-y-8">

        {/* Top Fields Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4">
          <div>
            <label className="block text-xs font-bold mb-1.5 text-slate-700 dark:text-slate-300">
              Training Type<span className="text-red-500 ml-0.5">*</span>
            </label>
            <select
              name="trainingType"
              value={formData.trainingType}
              onChange={handleChange}
              required
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
             <option value="">-- Select Training Type --</option>

            {trainingTypes.map(type => (
              <option
                key={type.TRAINING_TYPE_ID}
                value={type.TRAINING_TYPE_ID}
              >
                {type.TRAINING_TYPE_NAME}
              </option>
            ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold mb-1.5 text-slate-700 dark:text-slate-300">
              Training Title<span className="text-red-500 ml-0.5">*</span>
            </label>
            <select
              name="trainingTitle"
              value={formData.trainingTitle}
              onChange={handleChange}
              required
              disabled={!formData.trainingType || loadingTitles}
              className="w-full px-3 py-2 border rounded"
            >
              <option value="">
                {loadingTitles ? 'Loading titles...' : '-- Select Training Title --'}
              </option>

              {trainingTitles.map(title => (
                <option
                  key={title.TRAINING_TITLE_ID}
                  value={title.TRAINING_TITLE_ID}
                >
                  {title.TITLE}
                </option>
              ))}

              <option value={OTHER_TITLE}>Others</option>
            </select>
          </div>

          {/* Empty div for layout if needed, or Training Source */}
          <div className="md:col-start-1 lg:col-start-3">
            <label className="block text-xs font-bold mb-1.5 text-slate-700 dark:text-slate-300">
              Training Source<span className="text-red-500 ml-0.5">*</span>
            </label>
            <select
              name="trainingSource"
              value={formData.trainingSource}
              onChange={handleChange}
              required
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">--Select Training Source--</option>
              <option value="Inhouse">Inhouse</option>
              <option value="Outside Agency (within country)">Outside Agency (within country)</option>
              <option value="International">International</option>
            </select>
          </div>

          {/* Training Title = Others: enter the title name */}
          {isOtherTitle && (
            <div>
              <label htmlFor="otherTitleName" className="block text-xs font-bold mb-1.5 text-slate-700 dark:text-slate-300">
                Enter Training Title<span className="text-red-500 ml-0.5">*</span>
              </label>
              <input
                id="otherTitleName"
                type="text"
                name="otherTitleName"
                value={formData.otherTitleName}
                onChange={handleChange}
                required
                maxLength={200}
                placeholder="Enter the training title"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold mb-1.5 text-slate-700 dark:text-slate-300">
              From Date<span className="text-red-500 ml-0.5">*</span>
            </label>
            <input
              type="date"
              name="fromDate"
              value={formData.fromDate}
              onChange={handleChange}
              required
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1.5 text-slate-700 dark:text-slate-300">
              To Date<span className="text-red-500 ml-0.5">*</span>
            </label>
            <input
              type="date"
              name="toDate"
              value={formData.toDate}
              onChange={handleChange}
              required
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {/* Outside Agency Name: Domestic training only */}
        {isWithinCountry && (

          <div>
            <label className="block text-xs font-bold mb-1.5">
              Name of Agency <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="outsideAgencyName"
              value={formData.outsideAgencyName}
              onChange={handleChange}
              required
              placeholder="Enter outside agency name"
              className="w-full px-3 py-2 text-sm border rounded"
            />
          </div>
        )}

        {/* Country: Domestic and International */}
        {(isWithinCountry || isInternational) && (

          <div>
            <label className="block text-xs font-bold mb-1.5">
              Country <span className="text-red-500">*</span>
            </label>
            <select
              name="country"
              value={formData.country || ''}
              onChange={handleChange}
              required
              disabled={loadingCountries || isWithinCountry}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded disabled:bg-gray-100"
              >

              <option value="">
                  {loadingCountries ? 'Loading countries...' : 'Select Country'}
              </option>

              {countries
                .filter((country) =>
                    isWithinCountry
                        ? String(country.id) === '80'
                        : true
                )
                .map((country) => (
                    <option
                        key={country.id}
                        value={String(country.id)}
                    >
                        {country.country}
                    </option>
                ))}
        </select>

          </div>
        )}

      {/* Location: Domestic and International */}
      {(isWithinCountry || isInternational) && (

        <div>
          <label className="block text-xs font-bold mb-1.5">
            Location <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            name="location"
            value={formData.location}
            onChange={handleChange}
            required
            placeholder="Enter location"
            className="w-full px-3 py-2 text-sm border rounded"
          />
        </div>
      )}

      {/* Count-only organisations: number of participants instead of selecting employees */}
      {isCountOnlyOrg && (
        <div>
          <label htmlFor="numberOfParticipant" className="block text-xs font-bold mb-1.5">
            Number of Participants <span className="text-red-500">*</span>
          </label>
          <input
            id="numberOfParticipant"
            type="number"
            min="1"
            step="1"
            name="numberOfParticipant"
            value={formData.numberOfParticipant}
            onChange={handleChange}
            required
            placeholder="Enter number of participants"
            className="w-full px-3 py-2 text-sm border rounded"
          />
        </div>
      )}

      {/* Expenditure: All training sources */}

      <div>
        <label className="block text-xs font-bold mb-1.5">
          Expenditure (In Lakh) <span className="text-red-500">*</span>
        </label>
        <input
          type="number"
          step="0.01"
          min="0"
          name="expenditure"
          value={formData.expenditure}
          onChange={handleChange}
          required
          placeholder="Enter expenditure amount"
          className="w-full px-3 py-2 text-sm border rounded"
        />
      </div>
        </div>

        {/* Participant Details Section: employee selection (not for count-only organisations) */}
        {!isCountOnlyOrg && (
          <ParticipantsTable
            handleAddParticipant={handleAddParticipant}
            handleRemoveParticipant={handleRemoveParticipant}
            handleStaffChange={handleStaffChange}
            loadingStaff={loadingStaff}
            participants={participants}
            staffList={staffList}
          />
        )}

        <FormActions
          onExit={() => navigate('/hr/hr-management/training-details')}
          submitLabel={trainingId ? 'Update' : 'Submit'}
          busyLabel={trainingId ? 'Updating...' : 'Saving...'}
          busy={isSubmitting}
        />

      </form>
    </div>
  );
}