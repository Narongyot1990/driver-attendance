Attribute VB_Name = "VariablePaymentsImport"
Option Explicit

Private Const ImportUrl As String = "https://driver-attendance-one.vercel.app/api/incentives/import"
Private Const ImportToken As String = "__INCENTIVE_IMPORT_TOKEN__"

Public Sub SaveVariablePayments()
    On Error GoTo Failed

    Dim book As Workbook
    Dim sheet As Worksheet
    Dim payments As ListObject
    Set book = Application.ActiveWorkbook
    If book Is Nothing Then Err.Raise vbObjectError + 1, , "Open the Variable Payments workbook first."

    Set sheet = book.Worksheets("Variable Payments")
    If sheet.ListObjects.Count <> 1 Then
        Err.Raise vbObjectError + 2, , "Expected one Excel table on the Variable Payments sheet."
    End If
    Set payments = sheet.ListObjects(1)
    If payments.DataBodyRange Is Nothing Then Err.Raise vbObjectError + 3, , "The Variable Payments table has no rows."

    Application.StatusBar = "Sending Variable Payments..."
    Dim request As Object
    Set request = CreateObject("WinHttp.WinHttpRequest.5.1")
    request.Open "POST", ImportUrl, False
    request.SetTimeouts 5000, 15000, 30000, 90000
    request.SetRequestHeader "Authorization", "Bearer " & ImportToken
    request.SetRequestHeader "Content-Type", "application/json; charset=utf-8"
    request.Send BuildPayload(book, payments)
    Debug.Print request.ResponseText

    If request.Status >= 200 And request.Status < 300 Then
        Application.StatusBar = "Saved Variable Payments. See Immediate Window for details."
    Else
        Application.StatusBar = "Variable Payments: HTTP " & request.Status & " - " & ResponseError(request.ResponseText)
    End If
    Exit Sub

Failed:
    Application.StatusBar = "Variable Payments: " & Err.Description
    Debug.Print "Variable Payments: " & Err.Description
End Sub

Private Function BuildPayload(ByVal book As Workbook, ByVal payments As ListObject) As String
    Dim values As Variant
    Dim headers As Variant
    values = payments.DataBodyRange.Value2
    headers = payments.HeaderRowRange.Value2

    Dim dateCol As Long, flsCol As Long, paymentCol As Long, qtyCol As Long, jobCol As Long
    Dim rateCol As Long, totalCol As Long, voidCol As Long, duplicateCol As Long
    dateCol = FindColumn(headers, "date")
    flsCol = FindColumn(headers, "fls id")
    paymentCol = FindColumn(headers, "payment type")
    qtyCol = FindColumn(headers, "qty")
    jobCol = FindColumn(headers, "job / trip / reason")
    rateCol = FindColumn(headers, "unit rate")
    totalCol = FindColumn(headers, "total payment")
    voidCol = FindColumn(headers, "void", False)
    duplicateCol = FindColumn(headers, "duplicate confirmed", False)

    Dim rowCount As Long, row As Long
    Dim items() As String
    rowCount = UBound(values, 1)
    ReDim items(1 To rowCount)

    For row = 1 To rowCount
        items(row) = "{" & _
            """workDate"":" & JsonString(WorkDateText(values(row, dateCol), book.Date1904)) & "," & _
            """flsId"":" & JsonString(CellText(values, row, flsCol)) & "," & _
            """paymentType"":" & JsonString(CellText(values, row, paymentCol)) & "," & _
            """qty"":" & JsonString(CellText(values, row, qtyCol)) & "," & _
            """jobReason"":" & JsonString(CellText(values, row, jobCol)) & "," & _
            """unitRateThb"":" & JsonString(CellText(values, row, rateCol)) & "," & _
            """totalPaymentThb"":" & JsonString(CellText(values, row, totalCol)) & "," & _
            """voided"":" & JsonFlag(CellText(values, row, voidCol)) & "," & _
            """duplicateConfirmed"":" & JsonFlag(CellText(values, row, duplicateCol)) & "}"
    Next row

    BuildPayload = "{""format"":""excel-vba"",""workbookName"":" & JsonString(book.Name) & _
        ",""expectedRowCount"":" & CStr(rowCount) & ",""rows"":[" & Join(items, ",") & "]}"
End Function

Private Function FindColumn(ByRef headers As Variant, ByVal label As String, Optional ByVal required As Boolean = True) As Long
    Dim col As Long, header As String, matches As Boolean
    For col = 1 To UBound(headers, 2)
        header = Replace(CStr(headers(1, col)), vbCr, " ")
        header = Replace(Replace(header, vbLf, " "), ChrW(160), " ")
        header = LCase$(Application.Trim(header))
        Select Case label
            Case "date": matches = (header = label Or Right$(header, 6) = "/ date")
            Case "fls id", "qty": matches = (Left$(header, Len(label)) = label)
            Case "job / trip / reason": matches = (InStr(header, "job") > 0 And InStr(header, "reason") > 0)
            Case "void", "duplicate confirmed": matches = (header = label)
            Case Else: matches = (InStr(header, label) > 0)
        End Select
        If matches Then
            FindColumn = col
            Exit Function
        End If
    Next col
    If required Then Err.Raise vbObjectError + 4, , "Missing Excel column " & label & "."
End Function

Private Function CellText(ByRef values As Variant, ByVal row As Long, ByVal col As Long) As String
    If col > 0 Then CellText = ValueText(values(row, col))
End Function

Private Function ValueText(ByVal value As Variant) As String
    If IsError(value) Then
        ValueText = "#EXCEL_ERROR"
    ElseIf VarType(value) = vbDouble Then
        ValueText = Trim$(Str$(value))
    Else
        ValueText = Trim$(CStr(value))
    End If
End Function

Private Function WorkDateText(ByVal value As Variant, ByVal uses1904 As Boolean) As String
    If VarType(value) <> vbDouble Then
        WorkDateText = ValueText(value)
        Exit Function
    End If

    Dim origin As Date, serial As Double
    serial = Fix(value)
    If serial < 0 Or serial > 2957003 Then
        WorkDateText = ValueText(value)
        Exit Function
    End If
    If uses1904 Then
        origin = DateSerial(1904, 1, 1)
    ElseIf serial < 60 Then
        origin = DateSerial(1899, 12, 31)
    ElseIf serial = 60 Then
        WorkDateText = "1900-02-29"
        Exit Function
    Else
        origin = DateSerial(1899, 12, 30)
    End If
    WorkDateText = Format$(DateAdd("d", serial, origin), "yyyy-mm-dd")
End Function

Private Function JsonFlag(ByVal value As String) As String
    Select Case LCase$(value)
        Case "yes", "true", "1": JsonFlag = "true"
        Case Else: JsonFlag = "false"
    End Select
End Function

Private Function JsonString(ByVal value As String) As String
    Dim encoded As String, ch As String, code As Long, i As Long
    For i = 1 To Len(value)
        ch = Mid$(value, i, 1)
        code = AscW(ch) And &HFFFF&
        Select Case code
            Case 34, 92: encoded = encoded & Chr$(92) & ch
            Case 32 To 126: encoded = encoded & ch
            Case Else: encoded = encoded & "\u" & Right$("0000" & Hex$(code), 4)
        End Select
    Next i
    JsonString = Chr$(34) & encoded & Chr$(34)
End Function

Private Function ResponseError(ByVal body As String) As String
    Dim pattern As Object, matches As Object
    Set pattern = CreateObject("VBScript.RegExp")
    pattern.Pattern = """error""\s*:\s*""([^""]*)"""
    Set matches = pattern.Execute(body)
    If matches.Count > 0 Then
        ResponseError = matches(0).SubMatches(0)
    Else
        ResponseError = "See Immediate Window for details."
    End If
End Function
