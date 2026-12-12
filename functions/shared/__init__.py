"""Shared, Azure-free logic for the invoice Functions.

validation.py and pdf.py deliberately import nothing from the Azure SDKs so
they can be unit-tested locally (see functions/tests/) without a storage
account. function_app.py is the only module that talks to Azure.
"""
