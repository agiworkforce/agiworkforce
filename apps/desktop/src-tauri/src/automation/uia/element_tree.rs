// SAFETY: UI Automation tree traversal requires unsafe COM FFI calls.
#![allow(unsafe_code)]

use super::*;

use crate::automation::types::{BoundingRectangle, ElementQuery, UIElementInfo};
use windows::Win32::UI::Accessibility::{
    IUIAutomationCondition, TreeScope_Children, TreeScope_Subtree, UIA_AutomationIdPropertyId,
    UIA_ButtonControlTypeId, UIA_CheckBoxControlTypeId, UIA_ClassNamePropertyId,
    UIA_ComboBoxControlTypeId, UIA_ControlTypePropertyId, UIA_DataItemControlTypeId,
    UIA_EditControlTypeId, UIA_ListItemControlTypeId, UIA_MenuItemControlTypeId,
    UIA_NamePropertyId, UIA_TextControlTypeId, UIA_WindowControlTypeId, UIA_CONTROLTYPE_ID,
    UIA_PROPERTY_ID,
};

// UIA_E_ELEMENTNOTAVAILABLE: the element's window closed between enumeration and the property read.
const UIA_E_ELEMENTNOTAVAILABLE: windows::core::HRESULT =
    windows::core::HRESULT(0x8004_0201_u32 as i32);

fn element_no_longer_available(error: &anyhow::Error) -> bool {
    error
        .downcast_ref::<windows::core::Error>()
        .is_some_and(|error| error.code() == UIA_E_ELEMENTNOTAVAILABLE)
}

// UIA_E_TIMEOUT: the provider did not answer within UI Automation's own time limit.
#[cfg(test)]
const UIA_E_TIMEOUT: windows::core::HRESULT = windows::core::HRESULT(0x8013_1505_u32 as i32);

/// Whether a UI Automation call failed because its provider timed out, which a
/// slow window can recover from, as opposed to any other failure.
#[cfg(test)]
pub(crate) fn is_uia_timeout(error: &anyhow::Error) -> bool {
    error
        .downcast_ref::<windows::core::Error>()
        .is_some_and(|error| error.code() == UIA_E_TIMEOUT)
}

fn available_element<T>(result: Result<T>) -> Result<Option<T>> {
    match result {
        Ok(element) => Ok(Some(element)),
        Err(error) if element_no_longer_available(&error) => Ok(None),
        Err(error) => Err(error),
    }
}

impl UIAutomationState {
    pub fn list_windows(&self) -> Result<Vec<UIElementInfo>> {
        let desktop = self.root_element()?;

        let true_condition = self
            .with_automation(|auto| unsafe { auto.CreateTrueCondition() })
            .map_err(|err| anyhow!("{err:?}"))?;

        let array = unsafe { desktop.FindAll(TreeScope_Children, &true_condition) }
            .map_err(|err| anyhow!("FindAll: {err:?}"))?;

        let count = unsafe { array.Length() }
            .map_err(|err| anyhow!("Failed to read array length: {err:?}"))?;

        let mut results = Vec::new();
        for index in 0..count {
            let Some(element) = available_element(
                unsafe { array.GetElement(index) }
                    .map_err(|error| anyhow::Error::new(error).context("GetElement")),
            )?
            else {
                continue;
            };
            if let Some(info) = available_element(self.describe_element(&element))? {
                results.push(info);
            }
        }

        Ok(results)
    }

    pub fn find_elements(
        &self,
        parent_id: Option<String>,
        query: &ElementQuery,
    ) -> Result<Vec<UIElementInfo>> {
        let parent = if let Some(parent_id) = parent_id {
            self.get_element(&parent_id)?
        } else if let Some(window_name) = &query.window {
            self.find_window(window_name.as_str(), query.window_class.as_deref())?
                .ok_or_else(|| anyhow!("Window '{window_name}' not found"))?
        } else {
            self.root_element()?
        };

        let condition = self.build_condition(query)?;

        // The message keeps the text callers already show; the typed cause stays
        // underneath so a caller can tell a UIA timeout from any other failure.
        let collection =
            unsafe { parent.FindAll(TreeScope_Subtree, &condition) }.map_err(|error| {
                let message = format!("FindAll: {error:?}");
                anyhow::Error::new(error).context(message)
            })?;

        let count = unsafe { collection.Length() }
            .map_err(|err| anyhow!("Failed to read collection length: {err:?}"))?;

        let max_results = query.max_results.unwrap_or(50);
        let mut results = Vec::new();

        for index in 0..count {
            if results.len() >= max_results {
                break;
            }

            let Some(element) = available_element(
                unsafe { collection.GetElement(index) }
                    .map_err(|error| anyhow::Error::new(error).context("GetElement")),
            )?
            else {
                continue;
            };
            if let Some(info) = available_element(self.describe_element(&element))? {
                results.push(info);
            }
        }

        Ok(results)
    }

    pub(super) fn extract_bounds(
        &self,
        element: &IUIAutomationElement,
    ) -> Result<Option<BoundingRectangle>> {
        let rect = unsafe { element.CurrentBoundingRectangle() }
            .map_err(|err| anyhow::Error::new(err).context("CurrentBoundingRectangle"))?;
        if rect.left == 0 && rect.right == 0 && rect.top == 0 && rect.bottom == 0 {
            return Ok(None);
        }
        let left = rect.left as f64;
        let top = rect.top as f64;
        let right = rect.right as f64;
        let bottom = rect.bottom as f64;
        Ok(Some(BoundingRectangle {
            left,
            top,
            width: (right - left).max(0.0),
            height: (bottom - top).max(0.0),
        }))
    }

    fn describe_element(&self, element: &IUIAutomationElement) -> Result<UIElementInfo> {
        let name = read_bstr(|| unsafe { element.CurrentName().ok() }).unwrap_or_default();
        let class_name = read_bstr(|| unsafe { element.CurrentClassName().ok() })
            .unwrap_or_else(|| "Unknown".into());
        let control_type_id = unsafe { element.CurrentControlType() }
            .map_err(|err| anyhow::Error::new(err).context("CurrentControlType"))?;
        let control_type = self.control_type_to_string(control_type_id);
        let bounding_rect = self.extract_bounds(element)?;
        let id = self.register_element(element)?;

        Ok(UIElementInfo {
            id,
            name,
            class_name,
            control_type,
            bounding_rect,
        })
    }

    pub fn find_window(
        &self,
        title: &str,
        class_name: Option<&str>,
    ) -> Result<Option<IUIAutomationElement>> {
        let root = self.root_element()?;
        let mut conditions = Vec::new();

        let name_condition = self.create_property_condition(UIA_NamePropertyId, title)?;
        conditions.push(name_condition);

        if let Some(class) = class_name {
            let class_condition = self.create_property_condition(UIA_ClassNamePropertyId, class)?;
            conditions.push(class_condition);
        }

        let condition = self.combine_conditions(&conditions, true)?;

        match unsafe { root.FindFirst(TreeScope_Children, &condition) } {
            Ok(element) => Ok(Some(element)),
            // FindFirst reports a missing match as a successful null COM pointer.
            // The windows projection represents that null pointer as Error::empty().
            Err(error) if error.code() == windows::core::HRESULT(0) => Ok(None),
            Err(error) => Err(anyhow!("FindFirst: {error:?}")),
        }
    }

    fn build_condition(&self, query: &ElementQuery) -> Result<IUIAutomationCondition> {
        let mut conditions = Vec::new();

        if let Some(name) = &query.name {
            conditions.push(self.create_property_condition(UIA_NamePropertyId, name)?);
        }

        if let Some(class_name) = &query.class_name {
            conditions.push(self.create_property_condition(UIA_ClassNamePropertyId, class_name)?);
        }

        if let Some(automation_id) = &query.automation_id {
            conditions
                .push(self.create_property_condition(UIA_AutomationIdPropertyId, automation_id)?);
        }

        if let Some(control_type) = &query.control_type {
            if let Some(control_type_id) = self.control_type_by_name(control_type) {
                let variant = VARIANT::from(control_type_id.0);

                let condition = self
                    .with_automation(|auto| unsafe {
                        auto.CreatePropertyCondition(UIA_ControlTypePropertyId, &variant)
                    })
                    .map_err(|err| anyhow!("CreatePropertyCondition: {err:?}"))?;
                conditions.push(condition);
            }
        }

        if conditions.is_empty() {
            self.with_automation(|auto| unsafe { auto.CreateTrueCondition() })
                .map_err(|err| anyhow!("{err:?}"))
        } else {
            self.combine_conditions(&conditions, true)
        }
    }

    fn create_property_condition(
        &self,
        property_id: UIA_PROPERTY_ID,
        value: &str,
    ) -> Result<IUIAutomationCondition> {
        let variant = VARIANT::from(BSTR::from(value));

        self.with_automation(|auto| unsafe { auto.CreatePropertyCondition(property_id, &variant) })
            .map_err(|err| anyhow!("CreatePropertyCondition: {err:?}"))
    }

    fn combine_conditions(
        &self,
        conditions: &[IUIAutomationCondition],
        and: bool,
    ) -> Result<IUIAutomationCondition> {
        if conditions.len() == 1 {
            return Ok(conditions[0].clone());
        }

        let mut combined = conditions[0].clone();
        for condition in &conditions[1..] {
            combined = self
                .with_automation(|auto| {
                    if and {
                        unsafe { auto.CreateAndCondition(&combined, condition) }
                    } else {
                        unsafe { auto.CreateOrCondition(&combined, condition) }
                    }
                })
                .map_err(|err| anyhow!("Combine conditions: {err:?}"))?;
        }
        Ok(combined)
    }

    #[allow(non_upper_case_globals)]
    fn control_type_by_name(&self, name: &str) -> Option<UIA_CONTROLTYPE_ID> {
        let normalized = name.trim().to_lowercase();
        match normalized.as_str() {
            "button" => Some(UIA_ButtonControlTypeId),
            "edit" | "textbox" | "text box" => Some(UIA_EditControlTypeId),
            "checkbox" | "check box" => Some(UIA_CheckBoxControlTypeId),
            "combo" | "combobox" | "dropdown" => Some(UIA_ComboBoxControlTypeId),
            "listitem" | "list item" => Some(UIA_ListItemControlTypeId),
            "menuitem" | "menu item" => Some(UIA_MenuItemControlTypeId),
            "dataitem" | "data item" => Some(UIA_DataItemControlTypeId),
            "text" | "label" => Some(UIA_TextControlTypeId),
            "window" => Some(UIA_WindowControlTypeId),
            _ => None,
        }
    }

    #[allow(non_upper_case_globals)]
    fn control_type_to_string(&self, control_type: UIA_CONTROLTYPE_ID) -> String {
        match control_type {
            UIA_ButtonControlTypeId => "Button".to_string(),
            UIA_EditControlTypeId => "Edit".to_string(),
            UIA_TextControlTypeId => "Text".to_string(),
            UIA_CheckBoxControlTypeId => "CheckBox".to_string(),
            UIA_ListItemControlTypeId => "ListItem".to_string(),
            UIA_ComboBoxControlTypeId => "ComboBox".to_string(),
            UIA_MenuItemControlTypeId => "MenuItem".to_string(),
            UIA_DataItemControlTypeId => "DataItem".to_string(),
            UIA_WindowControlTypeId => "Window".to_string(),
            other => format!("Control({})", other.0),
        }
    }
}

#[cfg(test)]
mod element_availability_tests {
    use super::*;

    #[test]
    fn only_an_element_not_available_error_counts_as_a_vanished_window() {
        let vanished = anyhow::Error::new(windows::core::Error::from(UIA_E_ELEMENTNOTAVAILABLE))
            .context("CurrentControlType");
        assert!(element_no_longer_available(&vanished));

        let access_denied = anyhow::Error::new(windows::core::Error::from(windows::core::HRESULT(
            0x8007_0005_u32 as i32,
        )))
        .context("CurrentControlType");
        assert!(!element_no_longer_available(&access_denied));

        assert!(!element_no_longer_available(&anyhow!(
            "CurrentControlType: HRESULT(0x80040201)"
        )));
    }

    #[test]
    fn only_a_uia_timeout_counts_as_a_timeout() {
        let timeout =
            anyhow::Error::new(windows::core::Error::from(UIA_E_TIMEOUT)).context("FindAll");
        assert!(is_uia_timeout(&timeout));

        let vanished = anyhow::Error::new(windows::core::Error::from(UIA_E_ELEMENTNOTAVAILABLE))
            .context("FindAll");
        assert!(!is_uia_timeout(&vanished));

        assert!(!is_uia_timeout(&anyhow!("FindAll: HRESULT(0x80131505)")));
    }

    #[test]
    fn unavailable_elements_are_skipped() {
        let error = anyhow::Error::new(windows::core::Error::from(UIA_E_ELEMENTNOTAVAILABLE));

        assert!(available_element::<()>(Err(error)).unwrap().is_none());
    }

    #[test]
    fn unavailable_elements_are_skipped_through_nested_method_context() {
        for method in [
            "GetElement",
            "GetRuntimeId",
            "CurrentControlType",
            "CurrentBoundingRectangle",
        ] {
            let error = anyhow::Error::new(windows::core::Error::from(UIA_E_ELEMENTNOTAVAILABLE))
                .context(method)
                .context("find_elements");

            assert!(available_element::<()>(Err(error)).unwrap().is_none());
        }
    }

    #[test]
    fn permission_errors_preserve_their_typed_cause_and_context() {
        let code = windows::core::HRESULT(0x8007_0005_u32 as i32);
        let error = anyhow::Error::new(windows::core::Error::from(code))
            .context("GetElement")
            .context("find_elements");

        let error = available_element::<()>(Err(error)).unwrap_err();

        assert_eq!(
            error.downcast_ref::<windows::core::Error>().unwrap().code(),
            code
        );
        let context: Vec<_> = error.chain().take(2).map(ToString::to_string).collect();
        assert_eq!(context, ["find_elements", "GetElement"]);
    }

    #[test]
    fn unknown_windows_errors_preserve_their_typed_cause_and_context() {
        let code = windows::core::HRESULT(0x8000_4005_u32 as i32);
        let error = anyhow::Error::new(windows::core::Error::from(code)).context("GetRuntimeId");

        let error = available_element::<()>(Err(error)).unwrap_err();

        assert_eq!(
            error.downcast_ref::<windows::core::Error>().unwrap().code(),
            code
        );
        assert_eq!(error.to_string(), "GetRuntimeId");
    }

    #[test]
    fn string_lookalikes_remain_errors() {
        let message = "GetElement: HRESULT(0x80040201)";
        let error = available_element::<()>(Err(anyhow!(message))).unwrap_err();

        assert_eq!(error.to_string(), message);
        assert!(error.downcast_ref::<windows::core::Error>().is_none());
    }

    #[test]
    fn available_elements_are_returned_without_requiring_a_clone() {
        #[derive(Debug, PartialEq)]
        struct Element {
            id: String,
        }

        let element = Element {
            id: "runtime-id".to_string(),
        };
        let result = available_element(Ok(element)).unwrap();

        assert_eq!(
            result,
            Some(Element {
                id: "runtime-id".to_string(),
            })
        );
    }
}
